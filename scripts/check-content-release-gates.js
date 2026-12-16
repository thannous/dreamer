#!/usr/bin/env node


'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const {
  DOCS_SRC_DIR,
  ROOT_DIR,
  getCollectionLanguages,
  getStaticPageConfig,
  getStaticPagePath,
  siteConfig,
} = require('./lib/docs-site-config');
const {
  readSourceDocument,
  walkFiles,
} = require('./lib/docs-source-utils');
const {
  findFirstSchemaByType,
  parseContentDate,
  parseJsonLdBlock,
  todayDateOnly,
  validateArticleDates,
  validateJsonLdDates,
} = require('./lib/article-date-contract');
const { catalogKey } = require('./lib/symbol-locales');

const BLOG_SOURCE_DIR = path.join(DOCS_SRC_DIR, 'content', 'blog');
const PAGE_SOURCE_DIR = path.join(DOCS_SRC_DIR, 'content', 'pages');
const CONTENT_DIR = path.join(DOCS_SRC_DIR, 'content');
// Catalog keys of the languages whose symbol pages the site publishes. Everything
// this gate checks (slugs, dates, illustrations, routes) is scoped to these. The
// catalogs in `data/` are shared with the mobile app and store the web locale
// pt-br under the app's `pt` key (lib/symbol-locales), so pt-BR is checked like
// every other published language.
const SYMBOL_LANGUAGES = getCollectionLanguages('symbols').map(catalogKey);

function staticPageSourceLanguages(pageId) {
  const page = getStaticPageConfig(pageId);
  if (!page) return [];
  return siteConfig.languages.filter((lang) => page.slugs?.[lang] != null);
}
const COMMERCIAL_PAGE_FAMILIES = [
  'page.ai-dream-interpretation-app',
  'page.alternatives',
  'page.android-dream-analysis-app',
  'page.dream-dictionary-app',
  'page.dream-journal-ultimate-alternative',
  'page.dreamkit-alternative',
  'page.dreamapp-alternative',
  'page.oniri-alternative',
  'page.pricing',
  'page.voice-dream-journal',
];
const MIN_COMMERCIAL_WORDS = 300;
const MIN_NEW_SYMBOL_DESCRIPTION_CHARS = 120;
const MIN_NEW_SYMBOL_PROMPT_CHARS = 12;
const MIN_NEW_SYMBOL_FAQ_ANSWER_CHARS = 50;
const MIN_SYMBOL_DOCUMENT_TITLE_CHARS = 35;
const MAX_SYMBOL_DOCUMENT_TITLE_CHARS = 60;
const MIN_SYMBOL_DOCUMENT_META_DESCRIPTION_CHARS = 110;
const MAX_SYMBOL_DOCUMENT_META_DESCRIPTION_CHARS = 160;
const GIT_JSON_MAX_BUFFER_BYTES = 16 * 1024 * 1024;
const RETIRED_MISATTRIBUTED_PMIDS = [
  '29316455',
  '20416888',
  '20620045',
  '12927121',
  '35366719',
];
const REQUIRED_COMMERCIAL_SCHEMA_TYPES = ['WebPage', 'BreadcrumbList', 'FAQPage'];
const COMMERCIAL_PAGES_WITHOUT_FAQ = new Set(['page.alternatives']);
const GOOGLE_SOFTWARE_APPLICATION_TYPES = [
  'SoftwareApplication',
  'MobileApplication',
  'WebApplication',
];
const GOOGLE_SOFTWARE_APPLICATION_SIGNAL_FIELDS = [
  'offers.price',
  'aggregateRating.ratingValue',
  'applicationCategory',
  'operatingSystem',
];
const COMMERCIAL_FAQ_MINIMUMS = new Map([
  ['page.ai-dream-interpretation-app', 2],
  ['page.dream-journal-ultimate-alternative', 2],
  ['page.dreamkit-alternative', 2],
  ['page.dreamapp-alternative', 2],
  ['page.oniri-alternative', 2],
]);
const HOME_PRODUCT_FACTS = {
  de: { audio: 'Sprachaudio wird nur für die Transkription verwendet und von Noctalia nicht dauerhaft gespeichert' },
  en: { audio: 'Voice audio is used only for transcription and is not persistently stored by Noctalia' },
  es: { audio: 'El audio de voz se utiliza solo para la transcripción y Noctalia no lo conserva de forma permanente' },
  fr: { audio: 'L’audio vocal sert uniquement à la transcription et n’est pas conservé durablement par Noctalia' },
  it: { audio: 'L’audio vocale viene usato solo per la trascrizione e non viene conservato in modo permanente da Noctalia' },
  'pt-br': { audio: 'O áudio de voz serve apenas para a transcrição e não é guardado de forma permanente pelo Noctalia' },
};
// Plan facts follow the app: `apps/dreamer/features/quota/limits.ts` is the source of truth and
// `{n}` is filled from it, so a changed limit fails this gate until the copy
// is updated. `retired` lists claims the app no longer supports.
const LIMITS_FILE = path.join(ROOT_DIR, 'apps', 'dreamer', 'features', 'quota', 'limits.ts');
const PLAN_FACT_PAGES = [
  ['page.home', true],
  ['page.pricing', true],
  ['page.faq', false],
];
const PLAN_FACT_COPY = {
  de: {
    analysis: '{n} Traumanalysen pro Monat',
    exploration: 'Geführte Erkundungen ohne monatliches Limit',
    freeMessages: 'Bis zu {n} Folgenachrichten pro analysiertem Traum',
    plusMessages: 'Bis zu {n} Folgenachrichten pro Traum',
    retired: [/\b(\d+|zwei|drei)\s+geführte\s+erkundungen\s+pro\s+monat/u, /unbegrenzte\s+folgenachrichten/u, /unbegrenzte\s+geführte\s+erkundungen/u],
  },
  en: {
    analysis: '{n} dream analyses per month',
    exploration: 'Guided explorations with no monthly limit',
    freeMessages: 'Up to {n} follow-up messages per analyzed dream',
    plusMessages: 'Up to {n} follow-up messages per dream',
    retired: [/\b(\d+|two|three)\s+guided\s+explorations\s+(per|a)\s+month/u, /unlimited\s+follow-up\s+messages/u, /unlimited\s+guided\s+explorations/u],
  },
  es: {
    analysis: '{n} análisis de sueños al mes',
    exploration: 'Exploraciones guiadas sin límite mensual',
    freeMessages: 'Hasta {n} mensajes de seguimiento por sueño analizado',
    plusMessages: 'Hasta {n} mensajes de seguimiento por sueño',
    retired: [/(\d+|dos|tres)\s+exploraciones\s+guiadas\s+al\s+mes/u, /mensajes\s+de\s+seguimiento\s+ilimitados/u, /exploraciones\s+guiadas\s+ilimitadas/u],
  },
  fr: {
    analysis: '{n} analyses de rêves par mois',
    exploration: 'Explorations guidées sans limite mensuelle',
    freeMessages: 'Jusqu’à {n} messages de suivi par rêve analysé',
    plusMessages: 'Jusqu’à {n} messages de suivi par rêve',
    retired: [/(\d+|deux|trois)\s+explorations\s+guidées\s+par\s+mois/u, /messages\s+de\s+suivi\s+illimités/u, /explorations\s+guidées\s+illimitées/u],
  },
  it: {
    analysis: '{n} analisi dei sogni al mese',
    exploration: 'Esplorazioni guidate senza limite mensile',
    freeMessages: 'Fino a {n} messaggi di approfondimento per sogno analizzato',
    plusMessages: 'Fino a {n} messaggi di approfondimento per sogno',
    retired: [/(\d+|due|tre)\s+esplorazioni\s+guidate\s+al\s+mese/u, /messaggi\s+di\s+approfondimento\s+illimitati/u, /esplorazioni\s+guidate\s+illimitate/u],
  },
  'pt-br': {
    analysis: '{n} análises de sonhos por mês',
    exploration: 'Explorações guiadas sem limite mensal',
    freeMessages: 'Até {n} mensagens de acompanhamento por sonho analisado',
    plusMessages: 'Até {n} mensagens de acompanhamento por sonho',
    retired: [/(\d+|duas|três)\s+explorações\s+guiadas\s+por\s+mês/u, /mensagens\s+de\s+acompanhamento\s+ilimitadas/u, /explorações\s+guiadas\s+ilimitadas/u],
  },
};
const PUBLIC_METADATA_FIELDS = [
  'title',
  'description',
  'ogTitle',
  'ogDescription',
  'ogImageAlt',
  'twitterTitle',
  'twitterDescription',
  'twitterImageAlt',
];
const DANGLING_END_WORDS = new Set([
  'a', 'an', 'and', 'avec', 'con', 'das', 'de', 'del', 'der', 'des', 'di', 'die', 'du',
  'e', 'ein', 'eine', 'einer', 'eines', 'el', 'et', 'for', 'für', 'il', 'la', 'las', 'le',
  'les', 'lo', 'los', 'mit', 'o', 'of', 'or', 'oder', 'ou', 'para', 'per', 'por', 'pour',
  'the', 'to', 'un', 'una', 'und', 'une', 'von', 'why', 'y',
]);
const TRUNCATED_CONNECTOR_CLAUSE = /(?:^|[:–—-]\s)(?:comment|come|como|cómo|wie)\s+(?:la|le|les|votre|vos|il|lo|i|gli|tua|tuo|tue|tuoi|el|los|las|tu|tus|der|die|das|dein|deine|ihr|ihre)\s+[\p{L}\p{M}-]+$/iu;
const SPANISH_ORTHOGRAPHY_RULES = [
  ['suenos', /\bsuenos\b/iu],
  ['rios', /\brios\b/iu],
  ['recordare', /\brecordare\b/iu],
  ['visualizate', /\bvisualizate\b/iu],
  ['fisico', /\bfisico\b/iu],
  ['telefono', /\btelefono\b/iu],
  ['manten', /(?<![\p{L}\p{M}])manten(?![\p{L}\p{M}])/iu],
  ['boligrafos', /\bboligrafos\b/iu],
  ['utiles', /\butiles\b/iu],
  ['ambar', /\bambar\b/iu],
  ['esta disenada', /\besta\s+disenada\b/iu],
  ['dispositivo medico', /\bdispositivo\s+medico\b/iu],
];

function decodeHtml(value) {
  return String(value || '')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&auml;/gi, 'ä')
    .replace(/&ouml;/gi, 'ö')
    .replace(/&uuml;/gi, 'ü');
}

function htmlToVisibleText(html) {
  return decodeHtml(
    String(html || '')
      .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
      .replace(/<!--([\s\S]*?)-->/g, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function countVisibleWords(html) {
  return htmlToVisibleText(html).match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)?.length || 0;
}

function normalizeText(value) {
  return htmlToVisibleText(value).toLocaleLowerCase().replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
}

function normalizeSymbolDescriptionTemplate(locale) {
  const description = normalizeText(locale?.shortDescription);
  const name = normalizeText(locale?.name);
  if (!description || !name) return description;

  const nameIndex = description.indexOf(name);
  if (nameIndex < 0 || nameIndex > 80) return description;

  const before = description.slice(nameIndex - 1, nameIndex);
  const after = description.slice(nameIndex + name.length, nameIndex + name.length + 1);
  if (
    (before && /[\p{L}\p{N}]/u.test(before)) ||
    (after && /[\p{L}\p{N}]/u.test(after))
  ) {
    return description;
  }

  return `${description.slice(0, nameIndex)}[symbol]${description.slice(nameIndex + name.length)}`;
}

function validateExpandedSymbolLocale(locale, prefix, errors) {
  if (typeof locale?.seoTitle !== 'string' || locale.seoTitle.trim() === '') {
    errors.push(`${prefix}: new symbols require a localized seoTitle`);
  }

  const description = htmlToVisibleText(locale?.shortDescription);
  if (description.length < MIN_NEW_SYMBOL_DESCRIPTION_CHARS) {
    errors.push(
      `${prefix}: new-symbol shortDescription needs at least ${MIN_NEW_SYMBOL_DESCRIPTION_CHARS} characters`
    );
  }

  const prompts = Array.isArray(locale?.askYourself) ? locale.askYourself : [];
  if (prompts.length < 3) {
    errors.push(`${prefix}: new symbols require at least 3 localized askYourself prompts`);
  }
  const normalizedPrompts = prompts.map((prompt) => normalizeText(prompt)).filter(Boolean);
  if (
    normalizedPrompts.length !== prompts.length ||
    normalizedPrompts.some((prompt) => prompt.length < MIN_NEW_SYMBOL_PROMPT_CHARS)
  ) {
    errors.push(
      `${prefix}: every new-symbol prompt needs at least ${MIN_NEW_SYMBOL_PROMPT_CHARS} visible characters`
    );
  }
  if (new Set(normalizedPrompts).size !== normalizedPrompts.length) {
    errors.push(`${prefix}: new-symbol prompts must be distinct`);
  }

  const faq = Array.isArray(locale?.faq) ? locale.faq : [];
  if (faq.length < 3) {
    errors.push(`${prefix}: new symbols require at least 3 localized FAQ entries`);
  }
  const questions = [];
  for (const item of faq) {
    const question = normalizeText(item?.question);
    const answer = htmlToVisibleText(item?.answer);
    questions.push(question);
    if (!question || question.length < MIN_NEW_SYMBOL_PROMPT_CHARS) {
      errors.push(`${prefix}: every new-symbol FAQ needs a substantive localized question`);
    }
    if (answer.length < MIN_NEW_SYMBOL_FAQ_ANSWER_CHARS) {
      errors.push(
        `${prefix}: every new-symbol FAQ answer needs at least ${MIN_NEW_SYMBOL_FAQ_ANSWER_CHARS} characters`
      );
    }
  }
  if (new Set(questions.filter(Boolean)).size !== questions.filter(Boolean).length) {
    errors.push(`${prefix}: new-symbol FAQ questions must be distinct`);
  }
}

function hasTruncatedConnectorClause(value) {
  const withoutBrand = String(value || '')
    .replace(/\s*\|\s*Noctalia\s*$/iu, '')
    .replace(/[.!?;,]+\s*$/u, '')
    .trim();
  return TRUNCATED_CONNECTOR_CLAUSE.test(withoutBrand);
}

function findSpanishOrthographyIssues(value) {
  const visibleText = htmlToVisibleText(value);
  return SPANISH_ORTHOGRAPHY_RULES
    .filter(([, pattern]) => pattern.test(visibleText))
    .map(([label]) => label);
}

function collectSchemaNodes(blocks) {
  const nodes = [];

  function visit(node) {
    if (Array.isArray(node)) {
      for (const child of node) visit(child);
      return;
    }
    if (!node || typeof node !== 'object') return;
    if (node['@type']) nodes.push(node);
    for (const value of Object.values(node)) visit(value);
  }

  for (const block of Array.isArray(blocks) ? blocks : []) {
    visit(parseJsonLdBlock(block));
  }
  return nodes;
}

function nodeHasType(node, type) {
  const values = Array.isArray(node?.['@type']) ? node['@type'] : [node?.['@type']];
  return values.includes(type);
}

function hasStructuredValue(value) {
  if (typeof value === 'string') return value.trim() !== '';
  if (Array.isArray(value)) return value.length > 0;
  if (value && typeof value === 'object') return Object.keys(value).length > 0;
  return value !== null && value !== undefined;
}

function validateSoftwareApplicationRichResults(nodes) {
  const errors = [];

  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!GOOGLE_SOFTWARE_APPLICATION_TYPES.some((type) => nodeHasType(node, type))) continue;

    const populatedFields = [
      hasStructuredValue(node?.offers?.price) ? 'offers.price' : null,
      hasStructuredValue(node?.aggregateRating?.ratingValue)
        ? 'aggregateRating.ratingValue'
        : null,
      hasStructuredValue(node?.applicationCategory) ? 'applicationCategory' : null,
      hasStructuredValue(node?.operatingSystem) ? 'operatingSystem' : null,
    ].filter(Boolean);

    if (populatedFields.length < 2) {
      errors.push(
        `${node?.name || '<unnamed software application>'}: Google Rich Results requires at least two of ${GOOGLE_SOFTWARE_APPLICATION_SIGNAL_FIELDS.join(', ')}; found ${populatedFields.join(', ') || 'none'}`
      );
    }
  }

  return errors;
}

function hasPersonOrOrganizationType(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const types = Array.isArray(value['@type']) ? value['@type'] : [value['@type']];
  return types.some((type) => type === 'Person' || type === 'Organization');
}

function isAbsoluteHttpUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

function hasValidDatasetLicense(value) {
  if (isAbsoluteHttpUrl(value)) return true;
  return (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    nodeHasType(value, 'CreativeWork') &&
    isAbsoluteHttpUrl(value.url)
  );
}

function validateDatasetRichResults(nodes) {
  const errors = [];

  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!nodeHasType(node, 'Dataset')) continue;
    const label = node?.name || '<unnamed dataset>';

    for (const property of ['creator', 'publisher']) {
      const values = Array.isArray(node?.[property]) ? node[property] : [node?.[property]];
      if (values.length === 0 || values.some((value) => !hasPersonOrOrganizationType(value))) {
        errors.push(`${label}: ${property} must be a Person or Organization object`);
      }
    }

    if (!hasValidDatasetLicense(node?.license)) {
      errors.push(
        `${label}: license must be an absolute URL or a CreativeWork with an absolute URL`
      );
    }
  }

  return errors;
}

function checkStructuredDataRichResultSources(errors) {
  const files = walkFiles(CONTENT_DIR, (filePath) => filePath.endsWith('.md'));
  let datasetCount = 0;
  let softwareApplicationCount = 0;

  for (const filePath of files) {
    const { meta } = readSourceDocument(filePath);
    try {
      const nodes = collectSchemaNodes(meta.jsonLd);
      softwareApplicationCount += nodes.filter((node) =>
        GOOGLE_SOFTWARE_APPLICATION_TYPES.some((type) => nodeHasType(node, type))
      ).length;
      datasetCount += nodes.filter((node) => nodeHasType(node, 'Dataset')).length;
      for (const error of validateSoftwareApplicationRichResults(nodes)) {
        errors.push(
          `[software app rich result] ${path.relative(ROOT_DIR, filePath)}: ${error}`
        );
      }
      for (const error of validateDatasetRichResults(nodes)) {
        errors.push(`[dataset rich result] ${path.relative(ROOT_DIR, filePath)}: ${error}`);
      }
    } catch (error) {
      errors.push(
        `[structured data rich result] ${path.relative(ROOT_DIR, filePath)}: invalid JSON-LD (${error.message})`
      );
    }
  }

  return { datasetCount, softwareApplicationCount };
}

function findMalformedSpanishInvertedQuestions(bodyHtml) {
  const text = htmlToVisibleText(bodyHtml);
  const findings = [];

  for (let index = text.indexOf('¿'); index >= 0; index = text.indexOf('¿', index + 1)) {
    const rest = text.slice(index + 1);
    const nextQuestionClose = rest.indexOf('?');
    const nextPeriod = rest.indexOf('.');
    const nextExclamation = rest.indexOf('!');
    const declarativeTerminator = [nextPeriod, nextExclamation]
      .filter((candidate) => candidate >= 0)
      .sort((a, b) => a - b)[0];

    if (
      declarativeTerminator != null &&
      (nextQuestionClose < 0 || declarativeTerminator < nextQuestionClose)
    ) {
      const excerptEnd = Math.min(rest.length, declarativeTerminator + 1, 180);
      findings.push(`¿${rest.slice(0, excerptEnd)}`);
    }
  }

  return findings;
}

function checkArticleDateSources(errors) {
  const files = walkFiles(BLOG_SOURCE_DIR, (filePath) => filePath.endsWith('.md'));
  let articleCount = 0;

  for (const filePath of files) {
    const { meta } = readSourceDocument(filePath);
    if (meta.layout !== 'blogArticle') continue;
    if (findFirstSchemaByType(meta.jsonLd, 'CollectionPage')) continue;
    articleCount += 1;
    if (meta.ogType !== 'article') {
      errors.push(
        `[article date] ${path.relative(ROOT_DIR, filePath)}: ogType must be article so date meta is rendered`
      );
    }
    const result = validateArticleDates(meta);
    for (const error of result.errors) {
      errors.push(`[article date] ${path.relative(ROOT_DIR, filePath)}: ${error}`);
    }
  }

  return articleCount;
}

function checkStructuredDataDateSources(errors) {
  const files = walkFiles(CONTENT_DIR, (filePath) => filePath.endsWith('.md'));
  let articleSchemaCount = 0;
  let datedPageSchemaCount = 0;

  for (const filePath of files) {
    const { meta } = readSourceDocument(filePath);
    try {
      const result = validateJsonLdDates(meta.jsonLd, meta);
      articleSchemaCount += result.articleCount;
      datedPageSchemaCount += result.datedPageCount;
      for (const error of result.errors) {
        errors.push(`[structured data date] ${path.relative(ROOT_DIR, filePath)}: ${error}`);
      }
    } catch (error) {
      errors.push(
        `[structured data date] ${path.relative(ROOT_DIR, filePath)}: invalid JSON-LD (${error.message})`
      );
    }
  }

  return { articleSchemaCount, datedPageSchemaCount };
}

function checkSpanishEditorialPunctuation(errors) {
  const files = walkFiles(BLOG_SOURCE_DIR, (filePath) => filePath.endsWith(`${path.sep}es.md`));
  let findingCount = 0;

  for (const filePath of files) {
    const { meta, body } = readSourceDocument(filePath);
    if (meta.layout !== 'blogArticle') continue;
    const findings = findMalformedSpanishInvertedQuestions(body);
    findingCount += findings.length;
    for (const excerpt of findings) {
      errors.push(
        `[Spanish inverted question] ${path.relative(ROOT_DIR, filePath)}: opening ¿ reaches a declarative terminator before ? near "${excerpt}"`
      );
    }
  }

  return { fileCount: files.length, findingCount };
}

function checkSpanishOrthography(errors) {
  const files = walkFiles(CONTENT_DIR, (filePath) => filePath.endsWith(`${path.sep}es.md`));
  let findingCount = 0;

  for (const filePath of files) {
    const { meta, body } = readSourceDocument(filePath);
    const publicMetadata = PUBLIC_METADATA_FIELDS
      .map((field) => meta[field])
      .filter((value) => typeof value === 'string')
      .join(' ');
    const issues = new Set([
      ...findSpanishOrthographyIssues(publicMetadata),
      ...findSpanishOrthographyIssues(body),
    ]);
    findingCount += issues.size;
    for (const issue of issues) {
      errors.push(
        `[Spanish orthography] ${path.relative(ROOT_DIR, filePath)}: unaccented form "${issue}" remains in public text`
      );
    }
  }

  return { fileCount: files.length, findingCount };
}

function checkMisattributedResearchLinks(errors) {
  const roots = [
    BLOG_SOURCE_DIR,
    path.join(ROOT_DIR, 'scripts', 'archive', 'seo-one-shots'),
  ];
  let fileCount = 0;

  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    for (const filePath of walkFiles(root, (candidate) => /\.(?:js|md)$/u.test(candidate))) {
      fileCount += 1;
      const source = fs.readFileSync(filePath, 'utf8');
      for (const pmid of RETIRED_MISATTRIBUTED_PMIDS) {
        // Match the stable identifier itself so alternate PubMed URL forms or
        // plain-text citations cannot silently reintroduce a retired source.
        if (source.includes(pmid)) {
          errors.push(
            `[misattributed research link] ${path.relative(ROOT_DIR, filePath)}: retired PMID ${pmid}`
          );
        }
      }
    }
  }

  return fileCount;
}

function checkCommercialPage(meta, body, pageId, lang, filePath, errors) {
  const wordCount = countVisibleWords(body);
  if (wordCount < MIN_COMMERCIAL_WORDS) {
    errors.push(
      `[thin commercial page] ${path.relative(ROOT_DIR, filePath)}: ${wordCount} visible words, minimum ${MIN_COMMERCIAL_WORDS}`
    );
  }

  let nodes;
  try {
    nodes = collectSchemaNodes(meta.jsonLd);
  } catch (error) {
    errors.push(`[commercial JSON-LD] ${path.relative(ROOT_DIR, filePath)}: ${error.message}`);
    return;
  }

  const requiredSchemaTypes = REQUIRED_COMMERCIAL_SCHEMA_TYPES.filter(
    (type) => type !== 'FAQPage' || !COMMERCIAL_PAGES_WITHOUT_FAQ.has(pageId)
  );
  for (const type of requiredSchemaTypes) {
    if (!nodes.some((node) => nodeHasType(node, type))) {
      errors.push(`[commercial schema] ${path.relative(ROOT_DIR, filePath)}: missing ${type}`);
    }
  }

  const pagePath = getStaticPagePath(pageId, lang);
  const canonicalUrl = pagePath ? `${siteConfig.domain}${pagePath}` : null;
  const webPage = nodes.find((node) => nodeHasType(node, 'WebPage'));
  if (canonicalUrl && webPage && webPage.url !== canonicalUrl && webPage['@id'] !== canonicalUrl) {
    errors.push(
      `[commercial schema] ${path.relative(ROOT_DIR, filePath)}: WebPage URL must match ${canonicalUrl}`
    );
  }

  const breadcrumb = nodes.find((node) => nodeHasType(node, 'BreadcrumbList'));
  const crumbItems = Array.isArray(breadcrumb?.itemListElement) ? breadcrumb.itemListElement : [];
  const lastCrumb = [...crumbItems].sort((a, b) => Number(a.position || 0) - Number(b.position || 0)).at(-1);
  if (canonicalUrl && breadcrumb && lastCrumb?.item !== canonicalUrl) {
    errors.push(
      `[commercial schema] ${path.relative(ROOT_DIR, filePath)}: final breadcrumb must match ${canonicalUrl}`
    );
  }

  const faq = nodes.find((node) => nodeHasType(node, 'FAQPage'));
  const questions = Array.isArray(faq?.mainEntity) ? faq.mainEntity : [];
  const visibleText = normalizeText(body);
  const minimumFaqQuestions = COMMERCIAL_FAQ_MINIMUMS.get(pageId) || 3;
  if (faq && questions.length < minimumFaqQuestions) {
    errors.push(
      `[commercial schema] ${path.relative(ROOT_DIR, filePath)}: FAQPage needs at least ${minimumFaqQuestions} questions`
    );
  }
  for (const question of questions) {
    const name = normalizeText(question?.name);
    const answer = normalizeText(question?.acceptedAnswer?.text);
    if (!name || !answer || !visibleText.includes(name) || !visibleText.includes(answer)) {
      errors.push(
        `[commercial schema] ${path.relative(ROOT_DIR, filePath)}: FAQ schema must reproduce a visible question and answer (${question?.name || 'unnamed'})`
      );
    }
  }
}

function checkCommercialContent(errors) {
  let pageCount = 0;
  for (const pageId of COMMERCIAL_PAGE_FAMILIES) {
    for (const lang of staticPageSourceLanguages(pageId)) {
      const filePath = path.join(PAGE_SOURCE_DIR, pageId, `${lang}.md`);
      if (!fs.existsSync(filePath)) {
        errors.push(`[commercial page] missing ${path.relative(ROOT_DIR, filePath)}`);
        continue;
      }
      pageCount += 1;
      const { meta, body } = readSourceDocument(filePath);
      checkCommercialPage(meta, body, pageId, lang, filePath, errors);
    }
  }
  return pageCount;
}

/** Reads the `QUOTAS` table from apps/dreamer/features/quota/limits.ts (null = unlimited). */
function readAppQuotas(source = fs.readFileSync(LIMITS_FILE, 'utf8')) {
  const block = source.match(/export const QUOTAS\b[^=]*=\s*\{([\s\S]*?)\n\};/);
  if (!block) throw new Error('apps/dreamer/features/quota/limits.ts: QUOTAS table not found');
  const quotas = {};
  for (const [, tier, body] of block[1].matchAll(/(\w+):\s*\{([^}]*)\}/g)) {
    quotas[tier] = {};
    for (const [, key, value] of body.matchAll(/(\w+):\s*(null|\d+)/g)) {
      quotas[tier][key] = value === 'null' ? null : Number(value);
    }
  }
  return quotas;
}

/**
 * Canonical plan-fact strings for one language, filled from the app quotas.
 * Throws when the quotas no longer match the shape these sentences describe,
 * so a product change forces a copy change instead of silently passing.
 */
function buildPlanFacts(lang, quotas) {
  const copy = PLAN_FACT_COPY[lang];
  if (!copy) return null;
  const { free, plus } = quotas;
  if (!free || !plus) throw new Error('apps/dreamer/features/quota/limits.ts: free and plus tiers are required');
  if (free.exploration !== null || plus.exploration !== null) {
    throw new Error('apps/dreamer/features/quota/limits.ts meters explorations again; update PLAN_FACT_COPY');
  }
  if (plus.analysis !== null) throw new Error('apps/dreamer/features/quota/limits.ts caps Plus analyses; update PLAN_FACT_COPY');
  for (const [tier, key] of [['free', 'analysis'], ['free', 'messagesPerDream'], ['plus', 'messagesPerDream']]) {
    if (!Number.isInteger(quotas[tier][key])) {
      throw new Error(`apps/dreamer/features/quota/limits.ts: ${tier}.${key} must be a number for PLAN_FACT_COPY`);
    }
  }
  const fill = (template, n) => template.replace('{n}', String(n));
  return {
    required: [
      fill(copy.analysis, free.analysis),
      copy.exploration,
      fill(copy.freeMessages, free.messagesPerDream),
      fill(copy.plusMessages, plus.messagesPerDream),
    ],
    retired: copy.retired,
  };
}

/** Returns the plan-fact problems in one page's visible and structured text. */
function evaluatePlanFacts({ facts, visibleText, schemaText = '', requireFacts }) {
  const problems = [];
  const visible = normalizeText(visibleText);
  if (requireFacts) {
    for (const fact of facts.required) {
      if (!visible.includes(normalizeText(fact))) problems.push(`missing "${fact}"`);
    }
  }
  const everything = `${visible}\n${normalizeText(schemaText)}`;
  for (const pattern of facts.retired) {
    const match = everything.match(pattern);
    if (match) problems.push(`retired plan claim "${match[0]}"`);
  }
  return problems;
}

function checkPlanFacts(errors) {
  let quotas;
  try {
    quotas = readAppQuotas();
  } catch (error) {
    errors.push(`[plan facts] ${error.message}`);
    return 0;
  }
  let pageCount = 0;
  for (const [pageId, requireFacts] of PLAN_FACT_PAGES) {
    for (const lang of staticPageSourceLanguages(pageId)) {
      const filePath = path.join(PAGE_SOURCE_DIR, pageId, `${lang}.md`);
      const label = path.relative(ROOT_DIR, filePath);
      let facts;
      try {
        facts = buildPlanFacts(lang, quotas);
      } catch (error) {
        errors.push(`[plan facts] ${error.message}`);
        return pageCount;
      }
      if (!facts) {
        errors.push(`[plan facts] ${label}: no PLAN_FACT_COPY for "${lang}"`);
        continue;
      }
      const { meta, body } = readSourceDocument(filePath);
      let schemaText = '';
      try {
        schemaText = JSON.stringify(collectSchemaNodes(meta.jsonLd));
      } catch (error) {
        errors.push(`[plan facts] ${label}: ${error.message}`);
      }
      for (const problem of evaluatePlanFacts({ facts, visibleText: body, schemaText, requireFacts })) {
        errors.push(`[plan facts] ${label}: ${problem}`);
      }
      pageCount += 1;
    }
  }
  return pageCount;
}

function checkHomeProductFacts(errors) {
  const { androidBase, iphoneBase } = siteConfig.storeLinks;
  const hasBoth = (values, first, second) => Array.isArray(values) && values.length === 2 &&
    values.includes(first) && values.includes(second);
  let pageCount = 0;

  for (const lang of staticPageSourceLanguages('page.home')) {
    const filePath = path.join(PAGE_SOURCE_DIR, 'page.home', `${lang}.md`);
    const { meta, body } = readSourceDocument(filePath);
    const facts = HOME_PRODUCT_FACTS[lang];
    // Product-fact phrasing is only enforced for languages with canonical
    // fact strings; other home pages are still required to exist.
    if (!facts) {
      pageCount += 1;
      continue;
    }
    const visibleText = normalizeText(body);
    pageCount += 1;

    let nodes;
    try {
      nodes = collectSchemaNodes(meta.jsonLd);
    } catch (error) {
      errors.push(`[home product facts] ${path.relative(ROOT_DIR, filePath)}: ${error.message}`);
      continue;
    }

    const app = nodes.find((node) => nodeHasType(node, 'MobileApplication'));
    if (
      app?.['@id'] !== `${siteConfig.domain}/#mobile-application` ||
      app?.url !== `${siteConfig.domain}/` ||
      !hasBoth(app?.operatingSystem, 'Android', 'iOS') ||
      !hasBoth(app?.downloadUrl, androidBase, iphoneBase) ||
      !hasBoth(app?.offers?.url, androidBase, iphoneBase) ||
      app?.offers?.price !== '0'
    ) {
      errors.push(
        `[home product facts] ${path.relative(ROOT_DIR, filePath)}: MobileApplication identity, platforms, free-install Offer and both store URLs must stay aligned`
      );
    }

    const faq = nodes.find((node) => nodeHasType(node, 'FAQPage'));
    const questions = Array.isArray(faq?.mainEntity) ? faq.mainEntity : [];
    const privacyAnswer = questions
      .map((question) => question?.acceptedAnswer?.text)
      .find((answer) => normalizeText(answer).includes(normalizeText(facts.audio)));
    if (!privacyAnswer || !visibleText.includes(normalizeText(privacyAnswer))) {
      errors.push(
        `[home product facts] ${path.relative(ROOT_DIR, filePath)}: audio-retention FAQ must match visible copy`
      );
    }
  }

  return pageCount;
}

function terminalMetadataWord(value) {
  const withoutBrand = String(value || '').replace(/\s*\|\s*Noctalia\s*$/i, '');
  return withoutBrand
    .replace(/[.!?:;,–—-]+\s*$/u, '')
    .trim()
    .split(/\s+/)
    .at(-1)
    ?.toLocaleLowerCase()
    .replace(/[^\p{L}]+/gu, '');
}

function checkMetadataIntegrity(errors) {
  const roots = [
    path.join(DOCS_SRC_DIR, 'content', 'blog'),
    path.join(DOCS_SRC_DIR, 'content', 'pages'),
  ];
  let fileCount = 0;

  for (const root of roots) {
    for (const filePath of walkFiles(root, (candidate) => candidate.endsWith('.md'))) {
      fileCount += 1;
      const { meta } = readSourceDocument(filePath);
      for (const field of PUBLIC_METADATA_FIELDS) {
        const value = meta[field];
        if (typeof value !== 'string' || value === '') continue;
        if (/&(?:#\d+|#x[\da-f]+|[a-z][\da-z]+);/i.test(value)) {
          errors.push(
            `[metadata entity] ${path.relative(ROOT_DIR, filePath)}.${field}: use Unicode text, not a pre-escaped HTML entity`
          );
        }
        const terminalWord = terminalMetadataWord(value);
        if (
          terminalWord &&
          DANGLING_END_WORDS.has(terminalWord) &&
          (field.toLowerCase().includes('title') || /[.!?]\s*$/.test(value))
        ) {
          errors.push(
            `[truncated metadata] ${path.relative(ROOT_DIR, filePath)}.${field}: ends with dangling word "${terminalWord}"`
          );
        }
        if (field.toLowerCase().includes('title') && hasTruncatedConnectorClause(value)) {
          errors.push(
            `[truncated metadata] ${path.relative(ROOT_DIR, filePath)}.${field}: ends inside an unfinished connector clause`
          );
        }
      }
    }
  }
  return fileCount;
}

function checkReviewerIntegrity(errors) {
  let propertyCount = 0;
  let personCount = 0;

  function visit(node, filePath) {
    if (Array.isArray(node)) {
      for (const child of node) visit(child, filePath);
      return;
    }
    if (!node || typeof node !== 'object') return;

    if (Object.hasOwn(node, 'reviewedBy')) {
      propertyCount += 1;
      const reviewers = Array.isArray(node.reviewedBy) ? node.reviewedBy : [node.reviewedBy];
      for (const reviewer of reviewers) {
        const types = Array.isArray(reviewer?.['@type'])
          ? reviewer['@type']
          : [reviewer?.['@type']];
        const isNamedPerson =
          types.includes('Person') &&
          typeof reviewer?.name === 'string' &&
          reviewer.name.trim() !== '';
        if (isNamedPerson) {
          personCount += 1;
        } else {
          errors.push(
            `[reviewer integrity] ${path.relative(ROOT_DIR, filePath)}: reviewedBy must be a named Person, never the publisher Organization`
          );
        }
      }
    }

    for (const value of Object.values(node)) visit(value, filePath);
  }

  for (const filePath of walkFiles(CONTENT_DIR, (candidate) => candidate.endsWith('.md'))) {
    const { meta } = readSourceDocument(filePath);
    for (const block of Array.isArray(meta.jsonLd) ? meta.jsonLd : []) {
      try {
        visit(parseJsonLdBlock(block), filePath);
      } catch (error) {
        errors.push(`[reviewer JSON-LD] ${path.relative(ROOT_DIR, filePath)}: ${error.message}`);
      }
    }
  }

  return { personCount, propertyCount };
}

function readGitJson(revision, relativePath) {
  const result = spawnSync('git', ['show', `${revision}:${relativePath}`], {
    cwd: ROOT_DIR,
    encoding: 'utf8',
    maxBuffer: GIT_JSON_MAX_BUFFER_BYTES,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  if (result.error?.code === 'ENOBUFS') {
    throw new Error(
      `[git JSON baseline] ${relativePath} exceeds ${GIT_JSON_MAX_BUFFER_BYTES} bytes`
    );
  }
  if (result.status !== 0 || !result.stdout) return null;
  try {
    return JSON.parse(result.stdout);
  } catch (error) {
    throw new Error(
      `[git JSON baseline] ${relativePath} at ${revision} is invalid JSON: ${error.message}`
    );
  }
}

function baselineSymbolIds(currentPayload) {
  const relativePath = 'data/dream-symbols.json';
  const headPayload = readGitJson('HEAD', relativePath);
  const currentIds = new Set((currentPayload.symbols || []).map((symbol) => symbol.id));
  // A release-check archive intentionally has no .git metadata. Treat the
  // archived catalog as its own baseline there; the same run checks the local
  // Git worktree afterwards, where new-symbol requirements remain enforced.
  if (!headPayload) return currentIds;
  const headIds = new Set((headPayload?.symbols || []).map((symbol) => symbol.id));
  const workingTreeExpandsHead = [...currentIds].some((id) => !headIds.has(id));
  const baselinePayload = workingTreeExpandsHead ? headPayload : readGitJson('HEAD^', relativePath);
  return new Set((baselinePayload?.symbols || headPayload?.symbols || []).map((symbol) => symbol.id));
}

function previousCatalogPayload(currentPayload) {
  return previousJsonPayload('data/dream-symbols.json', currentPayload);
}

function previousJsonPayload(relativePath, currentPayload) {
  const headPayload = readGitJson('HEAD', relativePath);
  if (!headPayload) return null;
  if (JSON.stringify(headPayload) !== JSON.stringify(currentPayload)) return headPayload;
  return readGitJson('HEAD^', relativePath) || headPayload;
}

function checkChangedExtendedSymbolContent(errors) {
  const catalogs = [
    {
      relativePath: 'data/dream-symbols-extended.json',
      symbols: (payload) => payload?.symbols || {},
    },
    {
      relativePath: 'data/dream-symbols-extended-tier3.json',
      symbols: (payload) => payload || {},
    },
  ];
  let localeCount = 0;

  for (const catalog of catalogs) {
    const absolutePath = path.join(ROOT_DIR, catalog.relativePath);
    const payload = JSON.parse(fs.readFileSync(absolutePath, 'utf8'));
    const symbols = catalog.symbols(payload);
    for (const locales of Object.values(symbols)) {
      for (const lang of SYMBOL_LANGUAGES) {
        if (locales?.[lang]) localeCount += 1;
      }
    }

    const previousPayload = previousJsonPayload(catalog.relativePath, payload);
    if (!previousPayload) continue;
    const previousSymbols = catalog.symbols(previousPayload);
    const interpretations = new Map();
    for (const [symbolId, locales] of Object.entries(symbols)) {
      for (const lang of SYMBOL_LANGUAGES) {
        const normalized = normalizeText(locales?.[lang]?.fullInterpretation);
        if (!normalized) continue;
        const key = `${lang}\u0000${normalized}`;
        if (!interpretations.has(key)) interpretations.set(key, []);
        interpretations.get(key).push(symbolId);
      }
    }

    for (const [symbolId, locales] of Object.entries(symbols)) {
      for (const lang of SYMBOL_LANGUAGES) {
        const currentLocale = locales?.[lang];
        if (!currentLocale) continue;
        const previousLocale = previousSymbols?.[symbolId]?.[lang];
        const normalized = normalizeText(currentLocale.fullInterpretation);
        const previousNormalized = normalizeText(previousLocale?.fullInterpretation);
        if (normalized === previousNormalized) continue;
        if (!normalized) {
          errors.push(
            `[extended symbol interpretation] ${symbolId}.${lang} in ${catalog.relativePath} requires fullInterpretation`
          );
          continue;
        }
        const duplicates = interpretations.get(`${lang}\u0000${normalized}`) || [];
        if (duplicates.length > 1) {
          errors.push(
            `[extended symbol duplication] ${symbolId}.${lang} in ${catalog.relativePath} duplicates ${duplicates.filter((id) => id !== symbolId).join(', ')}`
          );
        }
      }
    }
  }

  return localeCount;
}

function withoutModifiedAt(value) {
  if (!value || typeof value !== 'object') return value;
  const clone = JSON.parse(JSON.stringify(value));
  delete clone.modifiedAt;
  return clone;
}

function withoutDocumentMetadata(value) {
  const clone = withoutModifiedAt(value);
  if (!clone || typeof clone !== 'object') return clone;
  delete clone.documentTitle;
  delete clone.documentMetaDescription;
  return clone;
}

function sharedSymbolFields(symbol) {
  const clone = withoutModifiedAt(symbol) || {};
  for (const lang of SYMBOL_LANGUAGES) delete clone[lang];
  // relatedArticles is keyed by locale, so changing one language must not
  // refresh the publication dates of every translated symbol page.
  delete clone.relatedArticles;
  return clone;
}

function localizedSymbolFields(symbol, lang) {
  return {
    // Search-result metadata experiments do not change visible editorial copy,
    // structured-data freshness, or sitemap lastmod values.
    content: withoutDocumentMetadata(symbol?.[lang]),
    relatedArticle: symbol?.relatedArticles?.[lang] || '',
  };
}

function checkOptionalSymbolDocumentMetadata(locale, prefix, errors) {
  if (Object.hasOwn(locale, 'documentTitle')) {
    const title = typeof locale.documentTitle === 'string' ? locale.documentTitle.trim() : '';
    const renderedLength = `${title} | Noctalia`.length;
    if (!title) {
      errors.push(`${prefix}: documentTitle must be a non-empty string`);
    } else if (/\|\s*Noctalia\s*$/i.test(title)) {
      errors.push(`${prefix}: documentTitle must omit the automatic | Noctalia suffix`);
    } else if (
      renderedLength < MIN_SYMBOL_DOCUMENT_TITLE_CHARS ||
      renderedLength > MAX_SYMBOL_DOCUMENT_TITLE_CHARS
    ) {
      errors.push(
        `${prefix}: rendered documentTitle must be ${MIN_SYMBOL_DOCUMENT_TITLE_CHARS}-${MAX_SYMBOL_DOCUMENT_TITLE_CHARS} characters`
      );
    }
  }

  if (Object.hasOwn(locale, 'documentMetaDescription')) {
    const description =
      typeof locale.documentMetaDescription === 'string'
        ? locale.documentMetaDescription.trim()
        : '';
    if (
      description.length < MIN_SYMBOL_DOCUMENT_META_DESCRIPTION_CHARS ||
      description.length > MAX_SYMBOL_DOCUMENT_META_DESCRIPTION_CHARS
    ) {
      errors.push(
        `${prefix}: documentMetaDescription must be ${MIN_SYMBOL_DOCUMENT_META_DESCRIPTION_CHARS}-${MAX_SYMBOL_DOCUMENT_META_DESCRIPTION_CHARS} characters`
      );
    }
  }
}

function checkChangedSymbolDates(payload, errors) {
  const catalogDate = parseContentDate(payload?.meta?.lastUpdated);
  if (!catalogDate) {
    errors.push('[symbol dates] meta.lastUpdated must be an explicit valid ISO date');
    return;
  }

  if (catalogDate.dateOnly > todayDateOnly()) {
    errors.push('[symbol dates] meta.lastUpdated cannot be in the future');
  }

  const previousPayload = previousCatalogPayload(payload);
  if (!previousPayload) return;
  const previousById = new Map(
    (previousPayload.symbols || []).map((symbol) => [symbol.id, symbol])
  );

  for (const symbol of payload.symbols || []) {
    const previous = previousById.get(symbol.id);
    const sharedChanged =
      !previous || JSON.stringify(sharedSymbolFields(symbol)) !== JSON.stringify(sharedSymbolFields(previous));
    if (sharedChanged) {
      const modified = parseContentDate(symbol.modifiedAt);
      if (!modified || modified.dateOnly !== catalogDate.dateOnly) {
        errors.push(
          `[symbol dates] ${symbol.id}: shared edits require modifiedAt=${catalogDate.dateOnly}`
        );
      }
    }

    for (const lang of SYMBOL_LANGUAGES) {
      const localeChanged =
        !previous ||
        JSON.stringify(localizedSymbolFields(symbol, lang)) !==
          JSON.stringify(localizedSymbolFields(previous, lang));
      if (!localeChanged && !sharedChanged) continue;
      const modified = parseContentDate(symbol?.[lang]?.modifiedAt || symbol?.modifiedAt);
      if (!modified || modified.dateOnly !== catalogDate.dateOnly) {
        errors.push(
          `[symbol dates] ${symbol.id}.${lang}: substantive edits require modifiedAt=${catalogDate.dateOnly}`
        );
      }
    }
  }
}

function checkSymbolLocalization(errors) {
  const symbolPath = path.join(ROOT_DIR, 'data', 'dream-symbols.json');
  const payload = JSON.parse(fs.readFileSync(symbolPath, 'utf8'));
  const symbols = Array.isArray(payload.symbols) ? payload.symbols : [];
  const previousSymbolIds = baselineSymbolIds(payload);
  const symbolIds = new Set(symbols.map((symbol) => symbol?.id).filter(Boolean));
  const seenIds = new Set();
  const seenSlugs = Object.fromEntries(SYMBOL_LANGUAGES.map((lang) => [lang, new Map()]));
  const seenDescriptionTemplates = Object.fromEntries(
    SYMBOL_LANGUAGES.map((lang) => [lang, new Map()])
  );

  for (const symbol of symbols) {
    const isExpandedInventory = !previousSymbolIds.has(symbol?.id);
    if (!symbol?.id || seenIds.has(symbol.id)) {
      errors.push(`[symbol inventory] missing or duplicate id: ${symbol?.id || '<missing-id>'}`);
    }
    seenIds.add(symbol?.id);
    if (isExpandedInventory) {
      const related = Array.isArray(symbol?.relatedSymbols) ? symbol.relatedSymbols : [];
      if (new Set(related).size < 3) {
        errors.push(`[symbol linking] ${symbol?.id}: new symbols require at least 3 distinct relatedSymbols`);
      }
      for (const relatedId of related) {
        if (relatedId === symbol.id || !symbolIds.has(relatedId)) {
          errors.push(`[symbol linking] ${symbol?.id}: invalid related symbol "${relatedId}"`);
        }
      }
    }
    for (const lang of SYMBOL_LANGUAGES) {
      const locale = symbol?.[lang];
      const prefix = `[symbol localization] ${symbol?.id || '<missing-id>'}.${lang}`;
      if (!locale || typeof locale !== 'object') {
        errors.push(`${prefix}: missing locale`);
        continue;
      }
      for (const field of ['slug', 'name', 'shortDescription']) {
        if (typeof locale[field] !== 'string' || locale[field].trim() === '') {
          errors.push(`${prefix}: missing ${field}`);
        }
      }
      checkOptionalSymbolDocumentMetadata(locale, prefix, errors);
      const slug = locale?.slug?.trim();
      if (slug) {
        const collision = seenSlugs[lang].get(slug);
        if (collision) {
          errors.push(`${prefix}: slug duplicates ${collision}.${lang}`);
        } else {
          seenSlugs[lang].set(slug, symbol.id);
        }
      }
      const descriptionTemplate = normalizeSymbolDescriptionTemplate(locale);
      if (descriptionTemplate) {
        const collision = seenDescriptionTemplates[lang].get(descriptionTemplate);
        if (collision) {
          errors.push(
            `${prefix}: shortDescription template duplicates ${collision}.${lang}`
          );
        } else {
          seenDescriptionTemplates[lang].set(descriptionTemplate, symbol.id);
        }
      }
      if (isExpandedInventory) {
        validateExpandedSymbolLocale(locale, prefix, errors);
      }
    }
  }

  checkChangedSymbolDates(payload, errors);

  if (payload?.meta?.totalSymbols !== symbols.length || payload?.meta?.symbolCount !== symbols.length) {
    errors.push(
      `[symbol inventory] metadata counts must equal the ${symbols.length} canonical symbol records`
    );
  }

  return symbols.length;
}

function runReleaseGates() {
  const errors = [];
  const articleCount = checkArticleDateSources(errors);
  const structuredDataDates = checkStructuredDataDateSources(errors);
  const { datasetCount, softwareApplicationCount } = checkStructuredDataRichResultSources(errors);
  const spanish = checkSpanishEditorialPunctuation(errors);
  const spanishOrthography = checkSpanishOrthography(errors);
  const researchLinkFileCount = checkMisattributedResearchLinks(errors);
  const commercialPageCount = checkCommercialContent(errors);
  const homePageCount = checkHomeProductFacts(errors);
  const planFactPageCount = checkPlanFacts(errors);
  const metadataFileCount = checkMetadataIntegrity(errors);
  const reviewers = checkReviewerIntegrity(errors);
  const symbolCount = checkSymbolLocalization(errors);
  const extendedSymbolLocaleCount = checkChangedExtendedSymbolContent(errors);

  return {
    articleCount,
    commercialPageCount,
    errors,
    extendedSymbolLocaleCount,
    homePageCount,
    planFactPageCount,
    metadataFileCount,
    reviewers,
    researchLinkFileCount,
    spanish,
    spanishOrthography,
    datasetCount,
    softwareApplicationCount,
    structuredDataDates,
    symbolCount,
  };
}

function main() {
  const result = runReleaseGates();
  if (result.errors.length > 0) {
    console.error(`[content-release-gates] Failed (${result.errors.length} issue(s)):`);
    for (const error of result.errors) console.error(`- ${error}`);
    process.exit(1);
  }

  console.log(
    `[content-release-gates] Passed: ${result.articleCount} article dates, ` +
      `${result.structuredDataDates.articleSchemaCount} article schemas, ` +
      `${result.structuredDataDates.datedPageSchemaCount} dated page schemas, ` +
      `${result.softwareApplicationCount} software application schemas, ` +
      `${result.datasetCount} dataset schemas, ` +
      `${result.spanish.fileCount} Spanish articles, ${result.commercialPageCount} commercial pages, ` +
      `${result.homePageCount} home product-fact pages, ${result.planFactPageCount} plan-fact pages, ` +
      `${result.metadataFileCount} metadata sources, ` +
      `${result.researchLinkFileCount} research-link sources, ` +
      `${result.symbolCount} fully localized symbols, ` +
      `${result.extendedSymbolLocaleCount} extended symbol locales.`
  );
  console.log('[content-release-gates] Symbol inventory generation is unlocked by all quality gates.');
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`[content-release-gates] Failed: ${error.message || error}`);
    process.exit(1);
  }
}

module.exports = {
  COMMERCIAL_PAGE_FAMILIES,
  MIN_COMMERCIAL_WORDS,
  PLAN_FACT_COPY,
  buildPlanFacts,
  evaluatePlanFacts,
  readAppQuotas,
  collectSchemaNodes,
  countVisibleWords,
  checkStructuredDataDateSources,
  findMalformedSpanishInvertedQuestions,
  findSpanishOrthographyIssues,
  checkMisattributedResearchLinks,
  checkChangedExtendedSymbolContent,
  hasTruncatedConnectorClause,
  htmlToVisibleText,
  normalizeSymbolDescriptionTemplate,
  terminalMetadataWord,
  validateExpandedSymbolLocale,
  validateDatasetRichResults,
  validateSoftwareApplicationRichResults,
  runReleaseGates,
};
