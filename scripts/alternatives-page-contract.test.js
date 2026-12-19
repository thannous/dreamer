const path = require('path');

const {
  DOCS_SRC_DIR,
  getAndroidStoreUrl,
  getStaticPageConfig,
  loadLocales,
  siteConfig,
} = require('./lib/docs-site-config');
const { readSourceDocument } = require('./lib/docs-source-utils');
const { comparisonChartPath, comparisonFeatureCounts, loadComparisonData, renderComparisonChart } = require('./lib/alternatives-table');

const PAGE_ID = 'page.alternatives';
const DATASET_IDENTIFIER = 'noctalia-dream-journal-apps-comparison-2026';
const DATASET_URL = 'https://noctalia.app/data/dream-journal-apps-comparison-2026.csv';
const comparisonRows = [...loadComparisonData().values()];
const datasetVersion = comparisonRows.map((row) => row.last_reviewed).sort().at(-1);
const featureCounts = comparisonFeatureCounts(comparisonRows);
const APP_NAMES = [
  'Noctalia',
  'DreamApp',
  'Oniri',
  'Dreamiary',
  'Dreamlab',
  'DreamKit',
  'Rosebud',
  'Dreamz Journal',
  'DreamMirror',
  'DreamStream',
  'DreamNotes',
];

function sourceFor(lang) {
  return readSourceDocument(
    path.join(DOCS_SRC_DIR, 'content', 'pages', PAGE_ID, `${lang}.md`)
  );
}

function schemas(meta) {
  return meta.jsonLd.map((block) => (typeof block === 'string' ? JSON.parse(block) : block));
}

function schemaByType(meta, type) {
  return schemas(meta).find((schema) => schema['@type'] === type);
}

describe('dream journal app comparison contract', () => {
  const page = getStaticPageConfig(PAGE_ID);
  const locales = loadLocales();
  const languages = siteConfig.languages.filter((lang) => page.slugs?.[lang] != null);

  it('publishes the comparison in every site language including Brazilian Portuguese', () => {
    expect(languages).toEqual(['en', 'fr', 'es', 'de', 'it', 'pt-br']);
    expect(page.slugs['pt-br']).toBe('apps-diario-de-sonhos');
  });

  it('counts the documented voice inputs, including the archived DreamMirror entry', () => {
    expect(loadComparisonData().get('DreamNotes').voice_capture).toBe('Yes');
    expect(loadComparisonData().get('DreamMirror').last_reviewed).toBe('2026-08-09');
    expect(featureCounts).toEqual([10, 9, 6, 4]);
  });

  it.each(languages)('matches the %s chart and its accessible description to the CSV', lang => {
    const { body } = sourceFor(lang);
    const locale = locales[lang];
    const svg = renderComparisonChart(lang, locale);
    const labels = locale.alternativesChart.labels;
    const counts = [...svg.matchAll(/>(\d+) \/ 11<\/text>/g)].map(([, n]) => Number(n));
    expect(counts).toEqual(featureCounts);
    const alt = labels.map((label, index) => `${label} ${featureCounts[index]}/11`).join(', ');
    expect(body).toContain(`alt="${alt}"`);
    expect(svg).toContain(alt.replaceAll('/', ' / '));
    expect(locale.alternativesChart.scope).toContain('DreamMirror');
    const notes = body.match(/<tr><td [^>]+>DreamNotes<\/td>(.*?)<\/tr>/)?.[1];
    expect(notes).toContain('Siri');
    expect(notes).toContain('Apple Watch');
    if (lang !== 'fr') expect(body).not.toContain('Gratuit avec options payantes');
  });

  it.each(languages)(
    'keeps %s content, conversion and evidence modules in parity',
    (lang) => {
      const { meta, body } = sourceFor(lang);
      const quickAnswer = body.slice(0, body.indexOf('id="findings"'));

      expect(meta.title.length).toBeGreaterThanOrEqual(35);
      expect(meta.description.length).toBeGreaterThanOrEqual(110);
      expect(meta.description.length).toBeLessThanOrEqual(160);
      expect(quickAnswer).toContain('href="#methodology"');
      expect(quickAnswer.replaceAll('&amp;', '&')).toContain(`href="${getAndroidStoreUrl(lang)}"`);
      expect(quickAnswer).toContain(`href="${siteConfig.storeLinks.iphoneBase}"`);
      expect(body).toContain('id="findings"');
      expect(body).toContain('id="feature-snapshot"');
      expect(body).toContain('id="methodology"');
      expect(body).toContain('id="dataset"');
      expect(body).toContain(comparisonChartPath(lang));
      const findings = body.slice(body.indexOf('id="findings"'), body.indexOf('id="feature-snapshot"'));
      const visibleCounts = [...findings.matchAll(/<p class="text-3xl[^"]*">(\d+)\D+11<\/p>/g)]
        .map((match) => Number(match[1]));
      expect(visibleCounts).toEqual(featureCounts);
    }
  );

  it.each(languages)(
    'keeps %s comparison schema aligned with the visible page',
    (lang) => {
      const { meta } = sourceFor(lang);
      const itemList = schemaByType(meta, 'ItemList');
      const dataset = schemaByType(meta, 'Dataset');
      const image = schemaByType(meta, 'ImageObject');

      expect(itemList.numberOfItems).toBe(11);
      expect(itemList.itemListElement.map((item) => item.name)).toEqual(APP_NAMES);
      expect(dataset).toMatchObject({
        identifier: DATASET_IDENTIFIER,
        dateCreated: '2026-07-12',
        dateModified: datasetVersion,
        version: datasetVersion,
        temporalCoverage: `2026-07-12/${datasetVersion}`,
        isAccessibleForFree: true,
        inLanguage: 'en',
      });
      expect(dataset.variableMeasured).toHaveLength(9);
      expect(dataset.distribution).toMatchObject({
        '@type': 'DataDownload',
        encodingFormat: 'text/csv',
        inLanguage: 'en',
        contentUrl: DATASET_URL,
      });
      expect(image).toMatchObject({
        '@type': 'ImageObject',
        encodingFormat: 'image/svg+xml',
        width: 1200,
        height: 675,
        contentUrl: siteConfig.domain + comparisonChartPath(lang),
        dateCreated: datasetVersion,
        creditText: 'Noctalia',
        copyrightNotice: '© 2026 Noctalia',
      });
      expect(image.license).toMatch(/^https:\/\/noctalia\.app\//);
      expect(image.acquireLicensePage).toMatch(/^https:\/\/noctalia\.app\//);
    }
  );
});
