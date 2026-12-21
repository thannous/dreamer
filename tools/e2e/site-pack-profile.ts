import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// A reference identifies a known template. It never gives a test credit for
// passing. All six documents of every pack are still checked against the catalogue.
type Hashes = Record<string, string>;
type Snapshot = { files: Hashes; servedOutputs: Hashes; revision: string; layouts?: Hashes; dependencies?: Record<string, string[]> };
type Reference = { revision: string; shared: string; pages: Hashes };
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const routes = [
  ['fr', 'symboles'], ['en', 'symbols'], ['es', 'simbolos'],
  ['de', 'traumsymbole'], ['it', 'simboli'], ['pt-br', 'simbolos'],
] as const;
type SymbolPage = { id: string } & Record<'fr' | 'en' | 'es' | 'de' | 'it' | 'pt', { slug: string }>;

const packPaths = (symbol: SymbolPage) => routes.map(([lang, route]) =>
  '/' + lang + '/' + route + '/' + symbol[lang === 'pt-br' ? 'pt' : lang].slug + '.html');

const validHash = (value: string | undefined) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export const packInputs = [
  '.nvmrc', 'package.json', 'package-lock.json', 'tools/e2e/package-lock.json', 'tools/e2e/e2e.config.ts',
  'scripts/serve-docs.js', 'scripts/lib/docs-preview.js', 'scripts/lib/docs-source-utils.js',
  'scripts/lib/site-media.js', 'docs-src/config/site-media.json', 'docs-src/config/site-media-storage.json',
  'docs-src/static/scripts/generate-symbol-pages.js',
];

// Only plain prose and the build stamp on these five independently hashed
// assets can vary. Preserve every tag, URL, heading, button, script, style,
// scene, condition and data attribute. Long words can break a layout.
export function editorialLayout(html: string, version: string) {
  const clean = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>|<p(?: class="(?:symbol-summary atlas-lead|atlas-scene-excerpt)")?>[^<>]+<\/p>/gi,
    (block, code) => code ? block : block.replace(/>([^<>]+)</, (whole, prose: string) =>
      !prose.trim() || /\S{32}/u.test(prose) ? whole : '>#<'));
  if (!/^(?:[0-9a-f]{12}|\d{8}-\d{6})$/.test(version)) return clean;
  return clean.replace(/(?:href="\/css\/(?:styles\.min|symbol)\.css|src="\/js\/(?:site-shell|language-dropdown|mobile-menu)\.js)\?v=([^"]+)"/g,
    (url, stamp) => stamp === version ? url.replace('?v=' + stamp, '?v=BUILD') : url);
}

// The generated symbol pages link their own stylesheets and scripts. Follow
// imports in the served JS too (site-shell loads the reader lazily). A missing
// file or an unsupported import makes the document ineligible for grouping.
const scopedAsset = (path: string) => /^docs\/(?:css\/.*\.css|js\/.*\.js)$/.test(path);

export function assetResolver(read: (path: string) => string, outputs: Hashes) {
  const edges = new Map<string, string[] | null>();
  function imports(file: string) {
    if (edges.has(file)) return edges.get(file)!;
    const source = read(file);
    edges.set(file, null);
    const refs: string[] = [];
    if (file.endsWith('.css')) {
      // The generated stylesheets are self-contained. Do not guess at CSS
      // imports, including escaped at-rules, until we support that grammar.
      if (/@(?:import|[^\s{]*\\)/i.test(source)) return null;
    } else {
      const { parseSync } = createRequire(import.meta.url)('oxc-parser') as typeof import('oxc-parser');
      const parsed = parseSync(file, source);
      if (parsed.errors.length) return null;
      const module = parsed.module;
      for (const item of module.staticImports) refs.push(item.moduleRequest.value);
      for (const item of module.staticExports) {
        for (const entry of item.entries) if (entry.moduleRequest) refs.push(entry.moduleRequest.value);
      }
      for (const { moduleRequest: span } of module.dynamicImports) {
        const literal = source.slice(span.start, span.end).match(/^(['"])([^'"\\]+)\1$/);
        if (!literal) return null;
        refs.push(literal[2]);
      }
    }
    edges.set(file, refs);
    return refs;
  }

  return (html: string, page: string): string[] | null => {
    const found = new Set<string>();
    function visit(from: string, url: string): boolean {
      if (!/^(?:\/[^/]|\.{1,2}\/)/.test(url)) return false;
      const file = 'docs' + new URL(url, 'https://noctalia.app' + from.slice(4)).pathname;
      if (!scopedAsset(file) || !validHash(outputs[file])) return false;
      if (found.has(file)) return true;
      found.add(file);
      return imports(file)?.every(child => visit(file, child)) ?? false;
    }
    if (/<base\b|@import\b|\bimport\s*\(/i.test(html)) return null;
    for (const [tag] of html.matchAll(/<(?:link|script)\b[^>]*>/gi)) {
      const script = /^<script/i.test(tag);
      if (script ? !/\bsrc\s*=/i.test(tag) : !/\bstylesheet\b/i.test(tag)) continue;
      const url = tag.match(script ? /\ssrc\s*=\s*["']([^"']+)["']/i : /\shref\s*=\s*["']([^"']+)["']/i)?.[1];
      // The external analytics URL is part of the unmodified markup.
      if (script && url === 'https://analytics.ahrefs.com/analytics.js') continue;
      if (!url || !visit(page, url)) return null;
    }
    return found.size ? [...found].sort() : null;
  };
}

// Calculate once per SDK invocation, before discovery, not once per worker.
// The original file hashes still qualify the run and its four-shard union.
export function packProfile(snapshot: Snapshot, symbols = catalog()) {
  const layouts: Hashes = {};
  const dependencies: Record<string, string[]> = {};
  const read = (file: string) => {
    const bytes = readFileSync(new URL('../../' + file, import.meta.url));
    if (createHash('sha256').update(bytes).digest('hex') !== snapshot.servedOutputs[file])
      throw new Error('Generated file changed: ' + file);
    return bytes.toString('utf8');
  };
  if (!snapshot.servedOutputs['docs/version.txt']) return {};
  const resolve = assetResolver(read, snapshot.servedOutputs);
  const version = read('docs/version.txt').trim();
  for (const symbol of symbols) {
    if (symbol.id === 'tiger') continue;
    for (const path of packPaths(symbol)) {
      const file = 'docs' + path;
      if (!snapshot.servedOutputs[file]) continue;
      const html = read(file);
      const assets = resolve(html, file);
      if (!assets) continue;
      layouts[file] = hash(editorialLayout(html, version));
      dependencies[file] = assets;
    }
  }
  return { layouts, dependencies };
}

// Fonts, media, generator and server inputs remain global. Each pack also
// includes the exact scripts and styles used across its six languages.
export function packReference(snapshot: Snapshot, symbols: SymbolPage[]): Reference {
  const { files, revision, servedOutputs } = snapshot;
  const assets = Object.keys(servedOutputs).filter(path => /^docs\/(?:js|css|fonts|img|logo)\//.test(path)).sort();
  if (packInputs.some(path => !validHash(files[path])) || assets.some(path => !validHash(servedOutputs[path]))
    || ['js', 'css', 'fonts', 'img', 'logo'].some(dir => !assets.some(path => path.startsWith('docs/' + dir + '/')))) {
    throw new Error('Missing symbol template inputs');
  }
  const common = snapshot.dependencies ? assets.filter(path => !scopedAsset(path)) : assets;
  const shared = hash([packInputs.map(path => [path, files[path]]), common.map(path => [path, servedOutputs[path]])]);
  const pages: Hashes = {};
  for (const symbol of symbols) {
    if (symbol.id === 'tiger') continue; // Separate journey and template.
    const html = packPaths(symbol).map(path => ['docs' + path, servedOutputs['docs' + path]]);
    if (html.every(([, digest]) => validHash(digest))) {
      const deps = snapshot.dependencies;
      if (deps && html.some(([file]) => !deps[file]?.length || !validHash(snapshot.layouts?.[file]))) continue;
      const resources = [...new Set(html.flatMap(([file]) => deps?.[file] ?? []))].sort();
      if (resources.some(file => !validHash(servedOutputs[file]))) continue;
      pages[symbol.id] = hash([
        html.map(([file, digest]) => [file, snapshot.layouts?.[file] ?? digest]),
        resources.map(file => [file, servedOutputs[file]]),
      ]);
    }
  }
  return { revision, shared, pages };
}

export function unchangedPacks(current: Reference, reference: Reference): Set<string> {
  if (![current.revision, reference.revision].every(sha => /^[a-f0-9]{40}$/.test(sha))
    || !validHash(current.shared) || current.shared !== reference.shared) return new Set();
  return new Set(Object.keys(current.pages).filter(id => current.pages[id] === reference.pages[id]));
}

function catalog(): SymbolPage[] {
  return JSON.parse(readFileSync(new URL('../../data/dream-symbols.json', import.meta.url), 'utf8')).symbols;
}

// Keep each real visit in an isolated SDK context. Attach batches of detached
// HTML reads to those visits, never a skipped test or a synthetic page open.
// list, run and collect all have the runner's source-start.json before discovery.
// Listing without a built site conservatively discovers every visit.
export function groupPacks<T extends { id: string; slug: string }>(
  packs: readonly T[], examples: readonly string[], unchanged: (id: string) => boolean, symbols = catalog(),
) {
  const available = new Map(packs.map(pack => [pack.id, pack]));
  const paths = new Set<string>();
  const pending = new Set(available.keys());
  if (pending.size !== packs.length) throw new Error('Duplicate symbol pack');
  for (const symbol of symbols) {
    if (symbol.id === 'tiger') continue;
    if (!pending.delete(symbol.id) || available.get(symbol.id)?.slug !== symbol.fr.slug)
      throw new Error('Missing, duplicate or mismatched pack: ' + symbol.id);
    for (const [lang, route] of routes) {
      const slug = symbol[lang === 'pt-br' ? 'pt' : lang]?.slug;
      const path = '/' + lang + '/' + route + '/' + slug;
      if (!slug || paths.has(path)) throw new Error('Missing or duplicate symbol URL: ' + path);
      paths.add(path);
    }
  }
  if (pending.size) throw new Error('Unknown symbol pack: ' + [...pending].join(', '));
  const selected = new Set(examples);
  if (!selected.size || selected.size !== examples.length || examples.some(id => !available.has(id)))
    throw new Error('Missing or duplicate example');
  const groups = examples.map(id => ({ visit: available.get(id)!, readings: [] as T[] }));
  let next = 0;
  for (const pack of packs) {
    if (selected.has(pack.id)) continue;
    if (unchanged(pack.id)) groups[next++ % examples.length].readings.push(pack);
    else groups.push({ visit: pack, readings: [] });
  }
  return groups;
}

type Receipt = { visit: string; checked: { id: string; paths: string[] }[] };

// The SDK checks test identities. Independently require every dictionary URL
// once, backed by a generated file and a completed visit in the same shard.
export function verifyPackReceipts(
  shards: { receipts: Receipt[]; visits: string[] }[], outputs: Hashes, symbols = catalog(),
) {
  const expected = new Map(symbols.filter(s => s.id !== 'tiger').map(s => [s.id, packPaths(s)]));
  const checked = new Set<string>();
  for (const { receipts, visits } of shards) {
    const pending = new Set(visits);
    if (pending.size !== visits.length) throw new Error('Duplicate symbol visit');
    for (const receipt of receipts) {
      const first = receipt.checked[0];
      if (!first || first.id !== receipt.visit || !pending.delete(first.paths[0]))
        throw new Error('Missing symbol visit: ' + receipt.visit);
      for (const { id, paths } of receipt.checked) {
        if (JSON.stringify(expected.get(id)) !== JSON.stringify(paths)
          || paths.some(path => checked.has(path) || !validHash(outputs['docs' + path])))
          throw new Error('Invalid symbol coverage: ' + id);
        expected.delete(id);
        paths.forEach(path => checked.add(path));
      }
    }
    if (pending.size) throw new Error('Missing symbol receipt');
  }
  if (expected.size) throw new Error('Missing symbol coverage: ' + [...expected.keys()].join(', '));
  return checked.size;
}

let unchanged: Set<string> | undefined;
export function sharedPack(id: string) {
  // run.mjs owns a new output directory per invocation. Both the start/end
  // checks and the shard collector reject changes to the site under test.
  if (!process.env.E2E_OUTPUT || process.env.E2E_SITE_ALL_LOCALES === '1') return false;
  if (!unchanged) {
    try {
      const output = join(fileURLToPath(new URL('.', import.meta.url)), process.env.E2E_OUTPUT);
      // A filtered run must still find each individual entry from a plain list.
      const { command } = JSON.parse(readFileSync(join(output, 'evidence.json'), 'utf8'));
      if (command.includes('--grep') || command.includes('--grep-invert')) {
        unchanged = new Set();
        return false;
      }
      const snapshot = JSON.parse(readFileSync(join(output, 'source-start.json'), 'utf8'));
      const current = packReference(snapshot, catalog());
      const reference = JSON.parse(readFileSync(new URL('./site-pack-reference.json', import.meta.url), 'utf8'));
      unchanged = unchangedPacks(current, reference);
    } catch {
      // Direct SDK runs, an absent reference or unknown inputs use all steps.
      unchanged = new Set();
    }
  }
  return unchanged.has(id);
}

// Only refresh from the same checkout after a reviewed full interaction run.
// The test runner never writes or promotes a reference.
if (import.meta.main) {
  const snapshot = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  Object.assign(snapshot, packProfile(snapshot));
  console.log(JSON.stringify(packReference(snapshot, catalog()), null, 2));
}
