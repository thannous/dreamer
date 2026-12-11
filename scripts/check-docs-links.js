#!/usr/bin/env node


/**
 * Checks `docs/` for broken internal links (and optionally external links).
 *
 * Usage:
 *   node scripts/check-docs-links.js
 *   node scripts/check-docs-links.js --external
 *
 * Options:
 *   --docs-dir=path         Defaults to ./docs
 *   --external              Also checks http(s) external links
 *   --include-templates     Include template HTML in checks (defaults to off)
 *   --concurrency=N         External link concurrency (default: 8)
 *   --timeout-ms=N          External link timeout in ms (default: 10000)
 *   --max-external=N        Limit number of external URLs checked
 */

const fs = require('fs');
const path = require('path');
const { indexDocsFiles, isSkippableUrl, resolveLinkTarget, stripQueryAndHash } = require('./lib/docs-link-targets');
const { publishedMediaPaths, readMedia, mediaRelativePath } = require('./lib/site-media');
const { assertDocsBuildReady } = require('./lib/docs-check-helpers');

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_CONCURRENCY = 8;
const INTERNAL_HOSTS = new Set(['noctalia.app', 'www.noctalia.app']);
const IGNORED_PATH_PREFIXES = ['/cdn-cgi/'];
const EXTERNAL_CHECK_HEADERS = {
  'user-agent': 'Mozilla/5.0 (compatible; NoctaliaDocsLinkChecker/1.0; +https://noctalia.app)',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'accept-language': 'en-US,en;q=0.9'
};
const TRANSIENT_EXTERNAL_ERROR_PATTERN =
  /aborted|certificate|eai_again|econnreset|enotfound|fetch failed|network|ssl|terminated|timeout|tls/i;
// Gateway errors some servers return to HEAD or under load (PubMed answered HEAD with 502 and a
// single request with 200). Retry with spaced GETs, then report continued unavailability as
// a warning: an external outage does not prove a broken link. Other failures still block.
const TRANSIENT_HTTP_STATUSES = new Set([502, 503, 504]);
const TRANSIENT_HTTP_RETRY_DELAYS_MS = [1000, 3000];

function parseArg(prefix) {
  const arg = process.argv.find((a) => a.startsWith(prefix));
  return arg ? arg.slice(prefix.length) : null;
}

function splitHash(raw) {
  const hashIndex = raw.indexOf('#');
  if (hashIndex === -1) return { withoutHash: raw, hash: '' };
  return { withoutHash: raw.slice(0, hashIndex), hash: raw.slice(hashIndex + 1) };
}

function isIgnoredPath(pathname) {
  if (!pathname) return false;
  const normalized = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return IGNORED_PATH_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

function isHttpUrl(raw) {
  const lower = String(raw || '').toLowerCase();
  return lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('//');
}

function toExternalUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return trimmed;
}

function classifyUrl(raw, media = null) {
  const trimmed = String(raw || '').trim();
  if (isSkippableUrl(trimmed)) return { kind: 'skip' };
  if (trimmed.startsWith('#')) return { kind: 'internal-fragment', fragment: trimmed.slice(1) };
  if (isHttpUrl(trimmed)) {
    try {
      const u = new URL(toExternalUrl(trimmed));
      // A versioned CDN URL still has to resolve to an actual image. Do not
      // exempt it as an unchecked external URL (including misspelled paths).
      const mediaPath = mediaRelativePath(media, u.href);
      if (mediaPath) return { kind: 'internal', path: '/' + mediaPath, protocol: u.protocol };
      if (INTERNAL_HOSTS.has(u.hostname)) {
        const pathname = u.pathname || '/';
        if (isIgnoredPath(pathname)) return { kind: 'skip' };
        const isProtocolRelative = trimmed.startsWith('//');
        const isHttp = u.protocol === 'http:';
        const recommendedUrl = isProtocolRelative
          ? `https:${trimmed}`
          : isHttp
            ? u.toString().replace(/^http:/, 'https:')
            : u.toString();
        return {
          kind: 'internal',
          path: pathname,
          fragment: (u.hash || '').replace(/^#/, ''),
          protocol: u.protocol,
          isProtocolRelative,
          recommendedUrl
        };
      }
      return { kind: 'external', url: u.toString() };
    } catch {
      return { kind: 'invalid', raw: trimmed };
    }
  }
  const { withoutHash, hash } = splitHash(trimmed);
  const withoutQueryAndHash = stripQueryAndHash(withoutHash);
  if (isIgnoredPath(withoutQueryAndHash)) return { kind: 'skip' };
  return { kind: 'internal', path: withoutQueryAndHash, fragment: hash };
}

function decodeHtmlAttribute(value) {
  return String(value || '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function parseTagAttributes(rawTag) {
  const attributes = new Map();
  const pattern = /([:@\w.-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;

  while ((match = pattern.exec(rawTag))) {
    attributes.set(match[1].toLowerCase(), decodeHtmlAttribute(match[2] ?? match[3] ?? match[4] ?? ''));
  }

  return attributes;
}

function matchTags(content, tagName) {
  return content.match(new RegExp(`<${tagName}\\b[^>]*>`, 'gi')) || [];
}

function extractLinksFromHtml(content) {
  const links = [];

  const pushAttr = (tagName, attr) => {
    for (const tag of matchTags(content, tagName)) {
      const attrs = parseTagAttributes(tag);
      const value = attrs.get(attr);
      if (!value) continue;
      const preconnect = tagName === 'link' && attrs.get('rel')?.trim().toLowerCase() === 'preconnect';
      links.push({ raw: value, tag: tagName, attr, preconnect });
    }
  };

  pushAttr('a', 'href');
  pushAttr('link', 'href');
  pushAttr('script', 'src');
  pushAttr('img', 'src');
  pushAttr('source', 'src');

  for (const tagName of ['img', 'source']) {
    for (const tag of matchTags(content, tagName)) {
      const srcset = parseTagAttributes(tag).get('srcset');
      if (!srcset) continue;
      const parts = srcset.split(',');
      for (const part of parts) {
        const candidate = part.trim().split(/\s+/)[0];
        if (candidate) links.push({ raw: candidate, tag: tagName, attr: 'srcset' });
      }
    }
  }

  for (const tag of matchTags(content, 'meta')) {
    const attrs = parseTagAttributes(tag);
    const property = attrs.get('property');
    const name = attrs.get('name');
    const contentValue = attrs.get('content');
    if (!contentValue) continue;
    if (property === 'og:image' || name === 'twitter:image') {
      links.push({ raw: contentValue, tag: 'meta', attr: 'content' });
    }
  }

  return links;
}

function extractAnchorsFromHtml(content) {
  const ids = new Set();
  const tagPattern = /<([a-z][\w:-]*)\b[^>]*>/gi;
  let match;

  while ((match = tagPattern.exec(content))) {
    const tagName = match[1].toLowerCase();
    const attrs = parseTagAttributes(match[0]);
    const id = attrs.get('id');
    if (id) ids.add(id);

    if (tagName === 'a') {
      const name = attrs.get('name');
      if (name) ids.add(name);
    }
  }

  return ids;
}

// A preconnect opens a connection. It does not request a document at the
// origin root. A real link to the same URL must still pass the full check.
function collectExternalUrl(urls, url, link, limit) {
  if (!urls.has(url) && urls.size >= limit) return;
  const originOnly = link.preconnect === true && url === new URL(url).origin + '/';
  urls.set(url, originOnly && urls.get(url) !== false);
}

async function checkExternalUrl(url, { timeoutMs, retryDelaysMs = TRANSIENT_HTTP_RETRY_DELAYS_MS, preconnectOnly = false }) {
  // Each request gets the whole timeout, so spaced retries are never cut short by an earlier one.
  const request = async (method) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method,
        redirect: preconnectOnly ? 'manual' : 'follow',
        signal: controller.signal,
        headers: EXTERNAL_CHECK_HEADERS
      });
      // Only the status matters: release the connection for the next request.
      response.body?.cancel().catch(() => {});
      return response;
    } finally {
      clearTimeout(timeout);
    }
  };
  const isOkStatus = (status) => status < 400 || status === 401 || status === 403 || status === 429;
  const formatError = (error) => String(error && error.message ? error.message : error);
  const canSkipTransientNetworkError = (errorMessage) =>
    TRANSIENT_EXTERNAL_ERROR_PATTERN.test(errorMessage);
  if (preconnectOnly) {
    try {
      // Any HTTP response proves the connection succeeded, even when a
      // media server has no index. DNS, TLS and connection failures block.
      const { status } = await request('HEAD');
      return { ok: true, status };
    } catch (error) {
      return { ok: false, status: 0, error: formatError(error) };
    }
  }
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const checkResponse = async (response) => {
    let status = response.status;
    if (TRANSIENT_HTTP_STATUSES.has(status)) {
      for (const delay of [0, ...retryDelaysMs]) {
        if (delay) await wait(delay);
        try {
          status = (await request('GET')).status;
        } catch {
          continue;
        }
        if (!TRANSIENT_HTTP_STATUSES.has(status)) break;
      }
    }
    return {
      ok: isOkStatus(status),
      status,
      ...(TRANSIENT_HTTP_STATUSES.has(status) ? { unavailable: true } : {})
    };
  };

  try {
    let res = await request('HEAD');
    if (res.status === 405 || res.status === 501) res = await request('GET');
    return await checkResponse(res);
  } catch {
    try {
      return await checkResponse(await request('GET'));
    } catch (fallbackError) {
      const errorMessage = formatError(fallbackError);
      if (canSkipTransientNetworkError(errorMessage)) {
        return { ok: true, status: 0, skipped: true, error: errorMessage };
      }
      return { ok: false, status: 0, error: errorMessage };
    }
  }
}

async function mapLimit(items, limit, mapper) {
  const results = new Array(items.length);
  let index = 0;
  async function worker() {
    while (true) {
      const i = index++;
      if (i >= items.length) return;
      results[i] = await mapper(items[i], i);
    }
  }
  const workers = Array.from({ length: Math.max(1, limit) }, () => worker());
  await Promise.all(workers);
  return results;
}

async function main() {
  assertDocsBuildReady(path.resolve(__dirname, '..'));
  const docsDirArg = parseArg('--docs-dir=');
  const docsDirAbs = path.resolve(docsDirArg || path.join(__dirname, '../docs'));
  const checkExternal = process.argv.includes('--external');
  const includeTemplates = process.argv.includes('--include-templates');
  const timeoutMs = Number(parseArg('--timeout-ms=')) || DEFAULT_TIMEOUT_MS;
  const concurrency = Number(parseArg('--concurrency=')) || DEFAULT_CONCURRENCY;
  const maxExternalRaw = parseArg('--max-external=');
  const maxExternal = maxExternalRaw ? Math.max(0, Number(maxExternalRaw)) : Infinity;

  if (!fs.existsSync(docsDirAbs)) {
    console.error(`❌ docs dir not found: ${docsDirAbs}`);
    process.exit(1);
  }

  const media = readMedia(path.resolve(__dirname, '..'));
  const externalMedia = publishedMediaPaths(path.resolve(__dirname, '..'), docsDirAbs);
  const relativeFilesSet = indexDocsFiles(docsDirAbs, { includeTemplates });
  const htmlFiles = Array.from(relativeFilesSet).filter((p) => p.toLowerCase().endsWith('.html'));

  console.log(`Scanning: ${docsDirAbs}`);
  console.log(`- HTML pages: ${htmlFiles.length}`);
  console.log(`- Total files: ${relativeFilesSet.size}`);
  console.log(`- External check: ${checkExternal ? 'ON' : 'OFF'}`);
  console.log(`- Templates included: ${includeTemplates ? 'YES' : 'NO'}`);

  const anchorsCache = new Map();
  const readHtml = (rel) => fs.readFileSync(path.join(docsDirAbs, rel), 'utf8');
  const getAnchorsFor = (rel) => {
    if (!anchorsCache.has(rel)) anchorsCache.set(rel, extractAnchorsFromHtml(readHtml(rel)));
    return anchorsCache.get(rel);
  };

  const brokenInternal = [];
  const externalUrls = new Map();
  let totalLinkRefs = 0;

  for (const pageRel of htmlFiles) {
    const content = readHtml(pageRel);
    const pageAnchors = getAnchorsFor(pageRel);

    const extracted = extractLinksFromHtml(content);
    totalLinkRefs += extracted.length;

    for (const link of extracted) {
      const classified = classifyUrl(link.raw, media);
      if (classified.kind === 'skip') continue;

      if (classified.kind === 'invalid') {
        brokenInternal.push({
          type: 'invalid-url',
          from: pageRel,
          raw: link.raw
        });
        continue;
      }

      if (classified.kind === 'external') {
        if (checkExternal) collectExternalUrl(externalUrls, classified.url, link, maxExternal);
        continue;
      }

      // Internal fragment on current page
      if (classified.kind === 'internal-fragment') {
        const fragment = classified.fragment;
        if (fragment && !pageAnchors.has(fragment)) {
          brokenInternal.push({
            type: 'missing-anchor',
            from: pageRel,
            raw: link.raw,
            target: pageRel,
            fragment
          });
        }
        continue;
      }

      // Internal link
      const internalPath = classified.path || '';
      const fragment = classified.fragment || '';

      if (
        (classified.protocol && classified.protocol.toLowerCase() === 'http:') ||
        classified.isProtocolRelative
      ) {
        brokenInternal.push({
          type: 'insecure-protocol',
          from: pageRel,
          raw: link.raw,
          recommended: classified.recommendedUrl
        });
      }

      const { resolvedPath: combined, file: targetFileRel } = resolveLinkTarget(relativeFilesSet, pageRel, internalPath);

      if (externalMedia.has(combined.replace(/^\/+/, ''))) continue;
      if (!targetFileRel) {
        brokenInternal.push({
          type: 'missing-target',
          from: pageRel,
          raw: link.raw,
          resolvedPath: combined
        });
        continue;
      }

      if (fragment && targetFileRel.toLowerCase().endsWith('.html')) {
        const anchors = getAnchorsFor(targetFileRel);
        if (!anchors.has(fragment)) {
          brokenInternal.push({
            type: 'missing-anchor',
            from: pageRel,
            raw: link.raw,
            target: targetFileRel,
            fragment
          });
        }
      }
    }
  }

  // External checks
  const brokenExternal = [];
  const skippedExternal = [];
  const unavailableExternal = [];
  if (checkExternal && externalUrls.size > 0) {
    const list = [...externalUrls];
    console.log(`\nChecking external URLs: ${list.length} (concurrency=${concurrency}, timeoutMs=${timeoutMs})`);

    const results = await mapLimit(list, concurrency, async ([url, preconnectOnly]) => {
      const res = await checkExternalUrl(url, { timeoutMs, preconnectOnly });
      return { url, ...res };
    });

    for (const r of results) {
      if (r.unavailable) unavailableExternal.push(r);
      else if (!r.ok) brokenExternal.push(r);
      else if (r.skipped) skippedExternal.push(r);
    }
  }

  // Report
  const missingTargets = brokenInternal.filter((b) => b.type === 'missing-target');
  const missingAnchors = brokenInternal.filter((b) => b.type === 'missing-anchor');
  const invalidUrls = brokenInternal.filter((b) => b.type === 'invalid-url');
  const insecureProtocols = brokenInternal.filter((b) => b.type === 'insecure-protocol');

  console.log('\nResults');
  console.log('-------');
  console.log(`Link references scanned: ${totalLinkRefs}`);
  console.log(
    `Broken internal: ${brokenInternal.length} (missing target=${missingTargets.length}, missing anchor=${missingAnchors.length}, invalid=${invalidUrls.length}, insecure protocol=${insecureProtocols.length})`
  );
  if (checkExternal) {
    console.log(`Broken external: ${brokenExternal.length}`);
    console.log(`External unavailable (non-blocking): ${unavailableExternal.length}`);
    console.log(`Skipped external transient network errors: ${skippedExternal.length}`);
  }

  if (brokenInternal.length > 0) {
    console.log('\nBroken internal links');
    for (const b of brokenInternal.slice(0, 200)) {
      if (b.type === 'missing-target') {
        console.log(`- [missing target] from=${b.from} href=${b.raw} resolved=${b.resolvedPath}`);
      } else if (b.type === 'missing-anchor') {
        console.log(`- [missing anchor] from=${b.from} href=${b.raw} target=${b.target} #${b.fragment}`);
      } else if (b.type === 'insecure-protocol') {
        console.log(`- [insecure protocol] from=${b.from} href=${b.raw} → use=${b.recommended}`);
      } else {
        console.log(`- [invalid url] from=${b.from} href=${b.raw}`);
      }
    }
    if (brokenInternal.length > 200) console.log(`... ${brokenInternal.length - 200} more`);
  }

  if (checkExternal && brokenExternal.length > 0) {
    console.log('\nBroken external links');
    for (const b of brokenExternal.slice(0, 200)) {
      console.log(`- [${b.status || 'ERR'}] ${b.url}${b.error ? ` (${b.error})` : ''}`);
    }
    if (brokenExternal.length > 200) console.log(`... ${brokenExternal.length - 200} more`);
  }

  if (unavailableExternal.length > 0) {
    console.warn('\nExternal availability warnings (not validated; publication may continue)');
    for (const warning of unavailableExternal) {
      console.warn(`- [${warning.status}] ${warning.url}`);
    }
  }

  const shouldFail = brokenInternal.length > 0 || (checkExternal && brokenExternal.length > 0);
  if (shouldFail) process.exit(1);

  console.log('\n✅ No broken links detected.');
  if (unavailableExternal.length || skippedExternal.length) {
    console.warn('Some external links could not be validated; see availability warnings above.');
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Fatal error:', err);
    process.exit(1);
  });
}

module.exports = { checkExternalUrl, classifyUrl, collectExternalUrl, extractLinksFromHtml };
