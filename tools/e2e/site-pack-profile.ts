import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// A reference identifies a known template. It never gives a test credit for
// passing. Every pack still opens its actual mobile page and checks its content.
type Hashes = Record<string, string>;
type Snapshot = { files: Hashes; servedOutputs: Hashes; revision: string };
type Reference = { revision: string; shared: string; pages: Hashes };
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const routes = [
  ['fr', 'symboles'], ['en', 'symbols'], ['es', 'simbolos'],
  ['de', 'traumsymbole'], ['it', 'simboli'], ['pt-br', 'simbolos'],
] as const;
type SymbolPage = { id: string } & Record<'fr' | 'en' | 'es' | 'de' | 'it' | 'pt', { slug: string }>;

const validHash = (value: string) => /^[a-f0-9]{64}$/.test(value);
export const packInputs = [
  '.nvmrc', 'package.json', 'package-lock.json', 'tools/e2e/package-lock.json', 'tools/e2e/e2e.config.ts',
  'scripts/serve-docs.js', 'scripts/lib/docs-preview.js', 'scripts/lib/docs-source-utils.js',
  'scripts/lib/site-media.js', 'docs-src/config/site-media.json', 'docs-src/config/site-media-storage.json',
  'docs-src/static/scripts/generate-symbol-pages.js',
];

// Reuse the runner's byte hashes, including generated scripts, styles, fonts,
// and images. A change to a shared resource conservatively expands every test.
export function packReference(snapshot: Snapshot, symbols: SymbolPage[]): Reference {
  const { files, revision, servedOutputs } = snapshot;
  const assets = Object.keys(servedOutputs).filter(path => /^docs\/(?:js|css|fonts|img|logo)\//.test(path)).sort();
  if (packInputs.some(path => !validHash(files[path])) || assets.some(path => !validHash(servedOutputs[path]))
    || ['js', 'css', 'fonts', 'img', 'logo'].some(dir => !assets.some(path => path.startsWith('docs/' + dir + '/')))) {
    throw new Error('Missing symbol template inputs');
  }
  const shared = hash([packInputs.map(path => [path, files[path]]), assets.map(path => [path, servedOutputs[path]])]);
  const pages: Hashes = {};
  for (const symbol of symbols) {
    if (symbol.id === 'tiger') continue; // Separate journey and template.
    const html = routes.map(([lang, route]) => {
      const key = lang === 'pt-br' ? 'pt' : lang;
      const path = 'docs/' + lang + '/' + route + '/' + symbol[key].slug + '.html';
      return [path, servedOutputs[path]];
    });
    if (html.every(([, digest]) => validHash(digest))) pages[symbol.id] = hash(html);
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

let unchanged: Set<string> | undefined;
export function sharedPack(id: string) {
  // run.mjs owns a new output directory per invocation. Both the start/end
  // checks and the shard collector reject changes to the site under test.
  if (!process.env.E2E_OUTPUT || process.env.E2E_SITE_ALL_LOCALES === '1') return false;
  if (!unchanged) {
    try {
      const path = join(fileURLToPath(new URL('.', import.meta.url)), process.env.E2E_OUTPUT, 'source-start.json');
      const current = packReference(JSON.parse(readFileSync(path, 'utf8')), catalog());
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
  console.log(JSON.stringify(packReference(snapshot, catalog()), null, 2));
}
