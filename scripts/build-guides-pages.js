#!/usr/bin/env node

const fs = require('fs');
const { conversionLinkAttributes } = require('./lib/docs-components/conversion-link');
const path = require('path');
const { imageSize } = require('../apps/site/dependencies')('image-size');
const { renderAhrefsAnalyticsScript } = require('./lib/ahrefs-analytics');
const { createRenderContext } = require('./lib/docs-components/context');
const { renderFooter: renderSharedFooter } = require('./lib/docs-components/footer');
const { renderNavigation } = require('./lib/docs-components/navigation');
const {
  getAndroidStoreUrl,
  getCollectionLanguages,
  getLanguageTag,
  siteConfig,
} = require('./lib/docs-site-config');
const { renderViewTransitionHeadStyles } = require('./lib/docs-view-transitions');
const { materializeGeneratedPage } = require('./lib/generated-page-writer');
const {
  SYMBOL_ATLAS_COLUMNS,
  getSymbolAtlasPosition,
  normalizePageTitle,
  prepareDictionarySymbols,
  renderDictionarySearchScript,
} = require('./lib/guide-dictionary-model');
const { finalizeSiteHtml } = require('./lib/docs-components/finalize-site-html');
const { createBlogTitleLookup } = require('./lib/blog-title-lookup');
const {
  getPageImageSet,
  getPageResponsiveImages,
  readImageAssetRegistry,
  renderResponsivePicture,
} = require('./lib/image-seo-assets');
const { guideArt, priorityArt, guideOrbit, illuminatedTitle } = require('./lib/docs-components/guide-scenes');
const { getPageIllustration } = require('./lib/page-illustrations');
const {
  SYMBOL_CARD_IMAGE_SIZES,
  SYMBOL_CARD_RESPONSIVE_WIDTHS,
  buildResponsiveSymbolImage,
  getGeneratedSymbolImage,
  loadSymbolImageRegistry,
} = require('./lib/symbol-image-assets');
const { aliasWebLocales } = require('./lib/symbol-locales');

const ROOT = path.join(__dirname, '..');
const DOCS_DIR = path.join(ROOT, 'docs');
const DATA_DIR = path.join(DOCS_DIR, 'data');
const ROOT_DATA_DIR = path.join(ROOT, 'data');
const DOCS_SRC_DIR = path.join(ROOT, 'docs-src');
const DOMAIN = 'https://noctalia.app';
const DEFAULT_SOCIAL_IMAGE = `${DOMAIN}/img/og/noctalia-dreamscape-v2-1200x630.jpg`;
const DRY_RUN = process.argv.includes('--dry-run');
const SYMBOL_IMAGE_REGISTRY = loadSymbolImageRegistry();
const SYMBOL_IMAGE_ALT_SUFFIX = {
  de: 'Traumillustration',
  en: 'dream symbol illustration',
  es: 'ilustración de símbolo onírico',
  fr: 'illustration de symbole onirique',
  it: 'illustrazione di simbolo onirico',
  'pt-br': 'ilustração de símbolo onírico',
};
const DICTIONARY_EDITORIAL_ASSET_ID = 'editorial.dream-symbols-dictionary';
const DICTIONARY_IMAGE_COPY = {
  de: {
    alt: 'Ein aufgeschlagenes Traumlexikon mit Schlüssel, Auge, Baum, Welle und Tür',
    caption: 'Traumsymbole werden hilfreicher, wenn sie mit Gefühlen, Kontext und persönlichen Assoziationen verbunden werden.',
  },
  en: {
    alt: 'An open dream dictionary surrounded by a key, eye, tree, wave and doorway',
    caption: 'Dream symbols become more useful when connected to emotion, context and personal associations.',
  },
  es: {
    alt: 'Un diccionario de sueños abierto rodeado de una llave, un ojo, un árbol, una ola y una puerta',
    caption: 'Los símbolos oníricos son más útiles cuando se relacionan con la emoción, el contexto y las asociaciones personales.',
  },
  fr: {
    alt: 'Un dictionnaire des rêves ouvert entouré d’une clé, d’un œil, d’un arbre, d’une vague et d’une porte',
    caption: 'Les symboles deviennent plus utiles lorsqu’ils sont reliés aux émotions, au contexte et aux associations personnelles.',
  },
  it: {
    alt: 'Un dizionario dei sogni aperto circondato da una chiave, un occhio, un albero, un’onda e una porta',
    caption: 'I simboli onirici diventano più utili quando sono collegati a emozioni, contesto e associazioni personali.',
  },
  'pt-br': {
    alt: 'Um dicionário dos sonhos aberto, cercado por uma chave, um olho, uma árvore, uma onda e uma porta',
    caption: 'Os símbolos dos sonhos ficam mais úteis quando ligados às emoções, ao contexto e às associações pessoais.',
  },
};
let IMAGE_SEO_REGISTRY = null;
try {
  IMAGE_SEO_REGISTRY = readImageAssetRegistry();
} catch (error) {
  if (error?.code !== 'ENOENT') throw error;
}

function resolveSymbolCardImage(symbolId, explicitIllustration) {
  const illustration =
    explicitIllustration?.src
      ? explicitIllustration
      : getGeneratedSymbolImage(symbolId, SYMBOL_IMAGE_REGISTRY);
  if (!illustration?.src) return null;

  const responsive = buildResponsiveSymbolImage(illustration, {
    fallbackWidth: SYMBOL_CARD_RESPONSIVE_WIDTHS[0],
    registry: SYMBOL_IMAGE_REGISTRY,
    widths: SYMBOL_CARD_RESPONSIVE_WIDTHS,
  });
  if (responsive) {
    return {
      ...responsive,
      sizes: SYMBOL_CARD_IMAGE_SIZES,
    };
  }

  const filePath = path.join(
    DOCS_SRC_DIR,
    'static',
    illustration.src.replace(/^\/+/, '')
  );
  if (!fs.existsSync(filePath)) return null;

  try {
    const dimensions = imageSize(fs.readFileSync(filePath));
    return {
      sizes: '',
      src: illustration.src,
      srcset: '',
      width: dimensions.width || 192,
      height: dimensions.height || 192,
    };
  } catch {
    return null;
  }
}

const SITE_MANIFEST = fs.existsSync(path.join(ROOT_DATA_DIR, 'site-manifest.json'))
  ? JSON.parse(fs.readFileSync(path.join(ROOT_DATA_DIR, 'site-manifest.json'), 'utf8'))
  : { collections: { blog: { entries: {} } } };

// Guide pages (hub, dictionary, curations) only exist in the guide collection
// languages, which also bound their hreflang and og:locale alternates.
const SUPPORTED_LANGS = getCollectionLanguages('guides');
// A guide language may have no blog (pt-br): its pages then never link to a
// blog article, rather than linking to one in another language.
const BLOG_LANGS = new Set(getCollectionLanguages('blog'));

const getBlogTitleBySlug = createBlogTitleLookup(SITE_MANIFEST);

function createGuidesShellContext(lang, currentPaths, activeNav) {
  const locales = Object.fromEntries(
    SUPPORTED_LANGS.map((candidate) => [
      candidate,
      { path: currentPaths[candidate] || `/${candidate}/guides/` },
    ])
  );

  return createRenderContext({
    manifest: SITE_MANIFEST,
    entryId: 'guide.index',
    meta: {
      lang,
      layout: 'generated',
      activeNav,
    },
    entryOverride: {
      id: `generated.guide.${activeNav}`,
      locales,
    },
  });
}

const COPY = {
  en: { label: 'Dream Guides', title: 'Dream Guides & Symbol Meanings | Noctalia', desc: "Browse Noctalia's dream guides: the dictionary plus themed pages for common, scary, positive, water, people, places, and transformation dreams.", intro: 'Start with the full dream symbols dictionary, then explore themed guides that group related dream patterns and meanings.', dictionary: 'Dream Symbols Dictionary', openDictionary: 'Open dictionary', openGuide: 'Open guide', browseAll: 'Browse all dream guides' },
  fr: { label: 'Guides des rêves', title: 'Guides des rêves et symboles oniriques | Noctalia', desc: 'Explorez les guides des rêves de Noctalia : dictionnaire des symboles, thèmes fréquents, cauchemars, eau, personnes, lieux et transformation.', intro: 'Commencez par le dictionnaire complet des symboles, puis explorez des guides thématiques qui regroupent des motifs oniriques proches.', dictionary: 'Dictionnaire des symboles de rêves', openDictionary: 'Ouvrir le dictionnaire', openGuide: 'Ouvrir le guide', browseAll: 'Parcourir tous les guides des rêves' },
  es: { label: 'Guías de sueños', title: 'Guías de sueños y significados de símbolos | Noctalia', desc: 'Explora las guías de sueños de Noctalia: diccionario de símbolos, sueños frecuentes, pesadillas, agua, personas, lugares y transformación.', intro: 'Empieza por el diccionario completo de símbolos y luego entra en guías temáticas que agrupan patrones y significados relacionados.', dictionary: 'Diccionario de símbolos de sueños', openDictionary: 'Abrir diccionario', openGuide: 'Abrir guía', browseAll: 'Ver todas las guías de sueños' },
  de: { label: 'Traumratgeber', title: 'Traumratgeber & Traumsymbole | Noctalia', desc: 'Entdecke Noctalias Traumratgeber: Traumsymbole-Lexikon sowie Guides zu häufigen Träumen, Albträumen, Wasser, Personen, Orten und Wandel.', intro: 'Starte mit dem vollständigen Traumsymbole-Lexikon und vertiefe dich dann in thematische Ratgeber zu verwandten Traumthemen.', dictionary: 'Traumsymbole-Lexikon', openDictionary: 'Lexikon öffnen', openGuide: 'Ratgeber öffnen', browseAll: 'Alle Traumratgeber ansehen' },
  it: { label: 'Guide ai sogni', title: 'Guide ai sogni e significati dei simboli | Noctalia', desc: 'Esplora le guide ai sogni di Noctalia: dizionario dei simboli e percorsi su sogni comuni, incubi, acqua, persone, luoghi e trasformazione.', intro: 'Inizia dal dizionario completo dei simboli e poi approfondisci con guide tematiche che raggruppano schemi e significati collegati.', dictionary: 'Dizionario dei simboli dei sogni', openDictionary: 'Apri il dizionario', openGuide: 'Apri la guida', browseAll: 'Sfoglia tutte le guide ai sogni' },
  'pt-br': { label: 'Guias dos sonhos', title: 'Guias dos sonhos e significados dos símbolos | Noctalia', desc: 'Explore os guias dos sonhos do Noctalia: o dicionário de símbolos e guias temáticos sobre sonhos comuns, pesadelos, água, pessoas, lugares e transformação.', intro: 'Comece pelo dicionário completo de símbolos e depois explore guias temáticos que reúnem padrões e significados de sonhos relacionados.', dictionary: 'Dicionário de símbolos dos sonhos', openDictionary: 'Abrir o dicionário', openGuide: 'Abrir o guia', browseAll: 'Ver todos os guias dos sonhos' },
};

const GUIDE_HUB_UI = {
  en: {
    eyebrow: 'Your questions',
    title: ['What would you like', 'to understand?'],
    questions: {
      'blog.recurring-dreams-meaning': 'Why do I keep having this dream?',
      'blog.how-to-remember-dreams': 'How can I remember my dreams?',
      'blog.dream-meanings': 'What do the images in my dream mean?',
    },
    allArticles: 'All articles',
    chooseTitle: 'Explore by topic',
    chooseIntro: 'Start with the dictionary or explore practical guides by theme.',
    featuredLabel: 'Dream dictionary',
    dictionarySummary: 'Access our dictionary of {symbolCount} dream symbols with meanings and reflection prompts.',
    dictionaryCta: 'Consult the dictionary',
    trustVerified: 'Verified content',
    trustVerifiedDesc: 'Guides written with sleep and dream research references.',
    trustUpdated: 'Updated regularly',
    trustUpdatedDesc: 'New guides and research added over time.',
    trustAccessible: 'Accessible to all',
    trustAccessibleDesc: 'Clear, practical content for every level.',
    symbolCount: 'symbols explored',
    pathSymbols: 'Symbols',
    pathSymbolsDesc: 'Understand the meaning of the most common dream symbols.',
    pathNightmares: 'Nightmares',
    pathNightmaresDesc: 'Decode your nocturnal fears to better tame them.',
    pathLucid: 'Lucid dream',
    pathLucidDesc: 'Learn to become aware and orient your dreams.'
  },
  fr: {
    eyebrow: 'Vos questions',
    title: ['Qu’aimeriez-vous', 'comprendre ?'],
    questions: {
      'blog.recurring-dreams-meaning': 'Pourquoi ce rêve revient-il ?',
      'blog.how-to-remember-dreams': 'Comment retenir mes rêves ?',
      'blog.dream-meanings': 'Que signifient les images de mon rêve ?',
    },
    allArticles: 'Tous les articles',
    chooseTitle: 'Explorer par thème',
    chooseIntro: 'Commencez par le dictionnaire ou explorez nos guides pratiques par thématique.',
    featuredLabel: 'Dictionnaire des rêves',
    dictionarySummary: 'Accédez à notre dictionnaire de {symbolCount} symboles de rêves avec significations et questions de réflexion.',
    dictionaryCta: 'Consulter le dictionnaire',
    trustVerified: 'Contenus vérifiés',
    trustVerifiedDesc: 'Guides rédigés avec des références sur le rêve et le sommeil.',
    trustUpdated: 'Mise à jour régulière',
    trustUpdatedDesc: 'De nouveaux guides et recherches ajoutés avec le temps.',
    trustAccessible: 'Accessible à tous',
    trustAccessibleDesc: 'Des contenus clairs et pratiques, pour tous les niveaux.',
    symbolCount: 'symboles explorés',
    pathSymbols: 'Symboles',
    pathSymbolsDesc: 'Comprenez la signification des symboles oniriques les plus courants.',
    pathNightmares: 'Cauchemars',
    pathNightmaresDesc: 'Décryptez vos peurs nocturnes pour mieux les apprivoiser.',
    pathLucid: 'Rêve lucide',
    pathLucidDesc: 'Apprenez à prendre conscience et à orienter vos rêves.'
  },
  es: {
    eyebrow: 'Tus preguntas',
    title: ['¿Qué te gustaría', 'entender?'],
    questions: {
      'blog.recurring-dreams-meaning': '¿Por qué se repite este sueño?',
      'blog.how-to-remember-dreams': '¿Cómo puedo recordar mis sueños?',
      'blog.dream-meanings': '¿Qué significan las imágenes de mi sueño?',
    },
    allArticles: 'Todos los artículos',
    chooseTitle: 'Explorar por tema',
    chooseIntro: 'Empieza por el diccionario o explora nuestras guías prácticas por tema.',
    featuredLabel: 'Diccionario de sueños',
    dictionarySummary: 'Accede a nuestro diccionario de {symbolCount} símbolos de sueños con significados y preguntas de reflexión.',
    dictionaryCta: 'Consultar diccionario',
    trustVerified: 'Contenido verificado',
    trustVerifiedDesc: 'Guías basadas en referencias sobre sueños y sueño.',
    trustUpdated: 'Actualización regular',
    trustUpdatedDesc: 'Nuevas guías e investigaciones añadidas con el tiempo.',
    trustAccessible: 'Accesible para todos',
    trustAccessibleDesc: 'Contenidos claros y prácticos para todos los niveles.',
    symbolCount: 'símbolos explorados',
    pathSymbols: 'Símbolos',
    pathSymbolsDesc: 'Comprende el significado de los símbolos oníricos más comunes.',
    pathNightmares: 'Pesadillas',
    pathNightmaresDesc: 'Descifra tus miedos nocturnos para apaciguarlos.',
    pathLucid: 'Sueño lúcido',
    pathLucidDesc: 'Aprende a tomar conciencia y orientar tus sueños.'
  },
  de: {
    eyebrow: 'Deine Fragen',
    title: ['Was möchtest du', 'verstehen?'],
    questions: {
      'blog.recurring-dreams-meaning': 'Warum kehrt dieser Traum immer wieder?',
      'blog.how-to-remember-dreams': 'Wie kann ich mich an meine Träume erinnern?',
      'blog.dream-meanings': 'Was bedeuten die Bilder in meinem Traum?',
    },
    allArticles: 'Alle Artikel',
    chooseTitle: 'Themen entdecken',
    chooseIntro: 'Starte im Lexikon oder erkunde praktische Ratgeber nach Thema.',
    featuredLabel: 'Traumlexikon',
    dictionarySummary: 'Öffne unser Lexikon mit {symbolCount} Traumsymbolen, Bedeutungen und Reflexionsfragen.',
    dictionaryCta: 'Lexikon öffnen',
    trustVerified: 'Geprüfte Inhalte',
    trustVerifiedDesc: 'Ratgeber mit Bezügen zu Traum- und Schlafforschung.',
    trustUpdated: 'Regelmäßig aktualisiert',
    trustUpdatedDesc: 'Neue Ratgeber und Forschung werden ergänzt.',
    trustAccessible: 'Für alle zugänglich',
    trustAccessibleDesc: 'Klare und praktische Inhalte für jedes Niveau.',
    symbolCount: 'Symbole erklärt',
    pathSymbols: 'Symbole',
    pathSymbolsDesc: 'Verstehe die häufigsten Traumsymbole.',
    pathNightmares: 'Albträume',
    pathNightmaresDesc: 'Entschlüssle nächtliche Ängste und lerne, damit umzugehen.',
    pathLucid: 'Klartraum',
    pathLucidDesc: 'Lerne, im Traum bewusst zu werden.'
  },
  it: {
    eyebrow: 'Le tue domande',
    title: ['Cosa vorresti', 'capire?'],
    questions: {
      'blog.recurring-dreams-meaning': 'Perché questo sogno si ripete?',
      'blog.how-to-remember-dreams': 'Come posso ricordare i miei sogni?',
      'blog.dream-meanings': 'Cosa significano le immagini del mio sogno?',
    },
    allArticles: 'Tutti gli articoli',
    chooseTitle: 'Esplora per tema',
    chooseIntro: 'Inizia dal dizionario o esplora le guide pratiche per tema.',
    featuredLabel: 'Dizionario dei sogni',
    dictionarySummary: 'Accedi al dizionario con {symbolCount} simboli dei sogni, significati e domande di riflessione.',
    dictionaryCta: 'Consulta il dizionario',
    trustVerified: 'Contenuti verificati',
    trustVerifiedDesc: 'Guide basate su riferimenti su sogni e sonno.',
    trustUpdated: 'Aggiornamento regolare',
    trustUpdatedDesc: 'Nuove guide e ricerche aggiunte nel tempo.',
    trustAccessible: 'Accessibile a tutti',
    trustAccessibleDesc: 'Contenuti chiari e pratici per ogni livello.',
    symbolCount: 'simboli esplorati',
    pathSymbols: 'Simboli',
    pathSymbolsDesc: 'Comprendi i simboli onirici più comuni.',
    pathNightmares: 'Incubi',
    pathNightmaresDesc: 'Decifra le paure notturne per gestirle meglio.',
    pathLucid: 'Sogno lucido',
    pathLucidDesc: 'Impara a diventare consapevole e orientare i sogni.'
  },
  'pt-br': {
    eyebrow: 'Guias dos sonhos',
    heroIntro: 'Uma porta, uma emoção, um rosto familiar… Explore o que ficou na memória ao acordar.',
    primaryCta: 'Explorar os guias',
    secondaryCta: 'Dicionário',
    chooseTitle: 'Por onde começar?',
    chooseIntro: 'Comece pelo dicionário ou explore os nossos guias práticos por tema.',
    featuredLabel: 'Dicionário dos sonhos',
    dictionarySummary: 'Acesse o nosso dicionário de {symbolCount} símbolos dos sonhos, com significados e perguntas para refletir.',
    dictionaryCta: 'Consultar o dicionário',
    trustVerified: 'Conteúdo verificado',
    trustVerifiedDesc: 'Guias escritos com referências da pesquisa sobre sono e sonhos.',
    trustUpdated: 'Atualização regular',
    trustUpdatedDesc: 'Novos guias e pesquisas acrescentados com o tempo.',
    trustAccessible: 'Acessível a todos',
    trustAccessibleDesc: 'Conteúdo claro e prático para todos os níveis.',
    symbolCount: 'símbolos explorados',
    pathSymbols: 'Símbolos',
    pathSymbolsDesc: 'Entenda o significado dos símbolos mais comuns nos sonhos.',
    pathNightmares: 'Pesadelos',
    pathNightmaresDesc: 'Decifre seus medos noturnos para lidar melhor com eles.',
    pathLucid: 'Sonho lúcido',
    pathLucidDesc: 'Aprenda a tomar consciência dos seus sonhos e a orientá-los.'
  }
};

const GUIDE_HUB_BLOG_SLUGS = {
  sleepScience: {
    en: 'why-we-dream-science',
    fr: 'pourquoi-nous-revons-science',
    es: 'por-que-sonamos-ciencia',
    de: 'warum-traeumen-wir-die-wissenschaft-hinter-ihren-naechtlichen-abenteuern',
    it: 'perche-sogniamo-la-scienza-dietro-le-tue-avventure-notturne'
  },
  journal: {
    en: 'dream-journal-guide',
    fr: 'guide-journal-reves',
    es: 'guia-diario-suenos',
    de: 'dream-journaling-der-vollstaendige-leitfaden-zum-aufzeichnen-ihrer-naechtlichen-abenteuer',
    it: 'dream-journaling-la-guida-completa-per-registrare-le-tue-avventure-notturne'
  },
  emotions: {
    en: 'dreams-mental-health',
    fr: 'reves-sante-mentale',
    es: 'suenos-salud-mental',
    de: 'traeume-und-psychische-gesundheit-wie-ihr-schlaf-ihren-geist-offenbart',
    it: 'sogni-e-salute-mentale-come-il-tuo-sonno-rivela-la-tua-mente'
  }
};

const GUIDE_HUB_BENTO_COPY = {
  en: [
    { key: 'understand', label: 'Practical guide', title: 'Understand your dreams', desc: 'The fundamentals for decoding the language of your unconscious.' },
    { key: 'science', label: 'Science', title: 'Sleep and dreams', desc: 'What science reveals about your nights and dreams.' },
    { key: 'interpretation', label: 'Interpretation', title: 'Interpretation methods', desc: 'Concrete techniques to analyze your dreams with more accuracy.' },
    { key: 'journal', label: 'Practice', title: 'Dream journal', desc: 'Methods and advice for keeping an effective journal.' },
    { key: 'emotions', label: 'Therapies', title: 'Dreams and emotions', desc: 'Use your dreams as a tool for self-knowledge and transformation.' },
    { key: 'spirituality', label: 'Spirituality', title: 'Dreams and spirituality', desc: 'Explore the spiritual and symbolic dimension of your dreams.' }
  ],
  fr: [
    { key: 'understand', label: 'Guide pratique', title: 'Comprendre ses rêves', desc: 'Que racontent les symboles qui reviennent dans vos rêves ?' },
    { key: 'science', label: 'Science', title: 'Le sommeil et les rêves', desc: 'Pourquoi rêve-t-on ? Suivez le cerveau au fil de la nuit.' },
    { key: 'interpretation', label: 'Interprétation', title: 'Interpréter un rêve', desc: 'Reliez les détails de votre rêve aux moments de la veille.' },
    { key: 'journal', label: 'Pratique', title: 'Journal de rêves', desc: 'Au réveil, par où commencer pour retenir un rêve ?' },
    { key: 'emotions', label: 'Psychologie', title: 'Rêves et émotions', desc: 'Comment le stress et les émotions se glissent-ils dans nos nuits ?' },
    { key: 'spirituality', label: 'Spiritualité', title: 'Rêves de transformation', desc: 'Quand un rêve de fin évoque un nouveau départ.' }
  ],
  es: [
    { key: 'understand', label: 'Guía práctica', title: 'Comprender tus sueños', desc: 'Los fundamentos para descifrar el lenguaje de tu inconsciente.' },
    { key: 'science', label: 'Ciencia', title: 'El sueño y los sueños', desc: 'Lo que la ciencia revela sobre tus noches y tus sueños.' },
    { key: 'interpretation', label: 'Interpretación', title: 'Métodos de interpretación', desc: 'Técnicas concretas para analizar tus sueños con precisión.' },
    { key: 'journal', label: 'Práctica', title: 'Diario de sueños', desc: 'Métodos y consejos para llevar un diario eficaz.' },
    { key: 'emotions', label: 'Terapias', title: 'Sueños y emociones', desc: 'Usa tus sueños como herramienta de conocimiento y transformación.' },
    { key: 'spirituality', label: 'Espiritualidad', title: 'Sueños y espiritualidad', desc: 'Explora la dimensión espiritual y simbólica de tus sueños.' }
  ],
  de: [
    { key: 'understand', label: 'Praxisratgeber', title: 'Träume verstehen', desc: 'Die Grundlagen, um die Sprache deines Unbewussten zu entschlüsseln.' },
    { key: 'science', label: 'Wissenschaft', title: 'Schlaf und Träume', desc: 'Was die Wissenschaft über deine Nächte und Träume zeigt.' },
    { key: 'interpretation', label: 'Deutung', title: 'Deutungsmethoden', desc: 'Konkrete Techniken, um Träume genauer zu analysieren.' },
    { key: 'journal', label: 'Praxis', title: 'Traumtagebuch', desc: 'Methoden und Tipps für ein wirksames Traumtagebuch.' },
    { key: 'emotions', label: 'Therapie', title: 'Träume und Gefühle', desc: 'Nutze Träume als Werkzeug für Erkenntnis und Wandel.' },
    { key: 'spirituality', label: 'Spiritualität', title: 'Träume und Spiritualität', desc: 'Erkunde die spirituelle und symbolische Dimension deiner Träume.' }
  ],
  it: [
    { key: 'understand', label: 'Guida pratica', title: 'Comprendere i sogni', desc: "Le basi per decifrare il linguaggio dell'inconscio." },
    { key: 'science', label: 'Scienza', title: 'Sonno e sogni', desc: 'Cosa rivela la scienza sulle tue notti e sui tuoi sogni.' },
    { key: 'interpretation', label: 'Interpretazione', title: 'Metodi di interpretazione', desc: 'Tecniche concrete per analizzare i sogni con precisione.' },
    { key: 'journal', label: 'Pratica', title: 'Diario dei sogni', desc: 'Metodi e consigli per tenere un diario efficace.' },
    { key: 'emotions', label: 'Terapie', title: 'Sogni ed emozioni', desc: 'Usa i sogni come strumento di conoscenza e trasformazione.' },
    { key: 'spirituality', label: 'Spiritualità', title: 'Sogni e spiritualità', desc: 'Esplora la dimensione spirituale e simbolica dei tuoi sogni.' }
  ],
  'pt-br': [
    { key: 'understand', label: 'Guia prático', title: 'Entender seus sonhos', desc: 'Os fundamentos para decifrar a linguagem do seu inconsciente.' },
    { key: 'science', label: 'Ciência', title: 'O sono e os sonhos', desc: 'O que a ciência revela sobre suas noites e seus sonhos.' },
    { key: 'interpretation', label: 'Interpretação', title: 'Métodos de interpretação', desc: 'Técnicas concretas para analisar seus sonhos com mais precisão.' },
    { key: 'journal', label: 'Prática', title: 'Diário de sonhos', desc: 'Métodos e dicas para manter um diário eficaz.' },
    { key: 'emotions', label: 'Terapias', title: 'Sonhos e emoções', desc: 'Use seus sonhos como ferramenta de autoconhecimento e transformação.' },
    { key: 'spirituality', label: 'Espiritualidade', title: 'Sonhos e espiritualidade', desc: 'Explore a dimensão espiritual e simbólica dos seus sonhos.' }
  ]
};

const GUIDE_HUB_DEPTH_COPY = {
  en: {
    title: 'How to use these guides',
    paragraphs: [
      'A dream guide works best when you start from the exact image that stayed with you after waking: a place, an animal, a person, a sensation, or a repeated action. Open the dictionary when you need a precise symbol, then use the themed guides when the dream belongs to a wider pattern such as fear, transformation, water, people, or familiar locations.',
      'Read each interpretation as a map, not a verdict. The same symbol can point to different meanings depending on your emotion in the dream, the role you played, and what is happening in your waking life. A dream about water, for example, can suggest emotional overload, renewal, memory, or uncertainty depending on whether you were swimming, drowning, watching waves, or crossing a river.',
      'For stronger results, compare the guide with a short dream journal entry. Note the date, the main feeling, the strongest image, and one real-life situation that might echo the dream. Patterns become clearer over several nights, especially for recurring dreams, nightmares, or dreams that appear during stress, exams, grief, relationship change, or creative work.',
      'Move from broad to specific: choose a theme first, then open the symbol page that matches the detail you remember most clearly. This keeps interpretation grounded and helps you avoid forcing one fixed meaning onto every dream.'
    ]
  },
  fr: {
    title: 'Comment utiliser ces guides',
    paragraphs: [
      "Un guide des rêves devient plus utile lorsque vous partez de l'image exacte qui reste au réveil : un lieu, un animal, une personne, une sensation ou une action répétée. Utilisez le dictionnaire pour un symbole précis, puis les guides thématiques quand le rêve appartient à un motif plus large comme la peur, la transformation, l'eau, les personnes ou les lieux familiers.",
      "Lisez chaque interprétation comme une carte, pas comme un verdict. Un même symbole peut changer de sens selon l'émotion ressentie, votre rôle dans la scène et ce qui se passe dans votre vie éveillée. Rêver d'eau peut par exemple évoquer une surcharge émotionnelle, un renouveau, un souvenir ou une incertitude selon que vous nagez, coulez, regardez des vagues ou traversez une rivière.",
      "Pour obtenir une lecture plus juste, comparez le guide avec une courte note de journal de rêves. Notez la date, l'émotion principale, l'image la plus forte et une situation réelle qui pourrait faire écho au rêve. Les motifs deviennent plus lisibles sur plusieurs nuits, surtout pour les rêves récurrents, les cauchemars ou les rêves liés au stress, aux examens, au deuil, aux changements relationnels ou à la créativité."
    ]
  },
  es: {
    title: 'Cómo usar estas guías',
    paragraphs: [
      'Una guía de sueños funciona mejor cuando empiezas por la imagen exacta que recuerdas al despertar: un lugar, un animal, una persona, una sensación o una acción repetida. Abre el diccionario cuando necesites un símbolo concreto y usa las guías temáticas cuando el sueño pertenezca a un patrón más amplio, como miedo, transformación, agua, personas o lugares familiares.',
      'Lee cada interpretación como un mapa, no como una sentencia. El mismo símbolo puede tener sentidos distintos según la emoción del sueño, el papel que tenías en la escena y lo que ocurre en tu vida despierta. Soñar con agua, por ejemplo, puede señalar carga emocional, renovación, memoria o incertidumbre según si nadabas, te hundías, mirabas olas o cruzabas un río.',
      'Para una lectura más precisa, compara la guía con una breve entrada de diario de sueños. Anota la fecha, la emoción principal, la imagen más intensa y una situación real que pueda resonar con el sueño. Los patrones aparecen con más claridad durante varias noches, sobre todo en sueños recurrentes, pesadillas o sueños que llegan con estrés, exámenes, duelo, cambios de relación o trabajo creativo.'
    ]
  },
  de: {
    title: 'So nutzt du diese Ratgeber',
    paragraphs: [
      'Ein Traumratgeber hilft am meisten, wenn du mit dem genauen Bild beginnst, das nach dem Aufwachen geblieben ist: ein Ort, ein Tier, eine Person, ein Gefühl oder eine wiederholte Handlung. Öffne das Lexikon für ein einzelnes Symbol und nutze die thematischen Ratgeber, wenn der Traum zu einem größeren Muster gehört, etwa Angst, Wandel, Wasser, Menschen oder vertrauten Orten.',
      'Lies jede Deutung als Orientierung, nicht als endgültiges Urteil. Dasselbe Symbol kann je nach Traumgefühl, deiner Rolle in der Szene und deiner aktuellen Lebenslage Unterschiedliches bedeuten. Wasser kann zum Beispiel emotionale Überforderung, Erneuerung, Erinnerung oder Unsicherheit anzeigen, je nachdem ob du schwimmst, untergehst, Wellen beobachtest oder einen Fluss überquerst.',
      'Noch genauer wird die Deutung, wenn du den Ratgeber mit einem kurzen Traumtagebuch verbindest. Notiere Datum, Hauptgefühl, stärkstes Bild und eine reale Situation, die zum Traum passen könnte. Muster werden über mehrere Nächte sichtbar, besonders bei wiederkehrenden Träumen, Albträumen oder Träumen, die während Stress, Prüfungen, Trauer, Beziehungswechseln oder kreativer Arbeit auftreten.',
      'Geh vom Allgemeinen zum Konkreten: Wähle zuerst ein Thema und öffne danach die Symbolseite, die zum stärksten Detail passt. So bleibt die Deutung geerdet und du vermeidest, jedem Traum dieselbe feste Bedeutung aufzuzwingen. Wenn ein Symbol mehrdeutig bleibt, vergleiche es mit einem zweiten Motiv aus demselben Traum, statt sofort eine einzige Erklärung zu wählen. Das macht die Auswertung stabiler.'
    ]
  },
  it: {
    title: 'Come usare queste guide',
    paragraphs: [
      "Una guida ai sogni è più utile quando parti dall'immagine precisa rimasta al risveglio: un luogo, un animale, una persona, una sensazione o un'azione ripetuta. Apri il dizionario quando ti serve un simbolo specifico e usa le guide tematiche quando il sogno fa parte di uno schema più ampio, come paura, trasformazione, acqua, persone o luoghi familiari.",
      "Leggi ogni interpretazione come una mappa, non come una sentenza. Lo stesso simbolo può cambiare significato in base all'emozione provata, al ruolo che avevi nella scena e a ciò che accade nella vita da sveglio. Sognare acqua, per esempio, può indicare sovraccarico emotivo, rinnovamento, memoria o incertezza a seconda che tu stia nuotando, affondando, guardando onde o attraversando un fiume.",
      'Per una lettura più precisa, confronta la guida con una breve nota nel diario dei sogni. Segna la data, l’emozione principale, l’immagine più forte e una situazione reale che potrebbe risuonare con il sogno. I pattern diventano più chiari su più notti, soprattutto con sogni ricorrenti, incubi o sogni legati a stress, esami, lutti, cambiamenti nelle relazioni o lavoro creativo.'
    ]
  },
  'pt-br': {
    title: 'Como usar estes guias',
    paragraphs: [
      'Um guia dos sonhos funciona melhor quando você parte da imagem exata que ficou na memória ao acordar: um lugar, um animal, uma pessoa, uma sensação ou uma ação repetida. Abra o dicionário quando precisar de um símbolo preciso e use os guias temáticos quando o sonho fizer parte de um padrão mais amplo, como medo, transformação, água, pessoas ou lugares conhecidos.',
      'Leia cada interpretação como um mapa, não como um veredito. O mesmo símbolo pode apontar para sentidos diferentes conforme a emoção que você sentiu no sonho, o papel que teve na cena e o que está acontecendo na sua vida desperta. Sonhar com água, por exemplo, pode sugerir sobrecarga emocional, renovação, memória ou incerteza, dependendo de você estar nadando, se afogando, olhando as ondas ou atravessando um rio.',
      'Para uma leitura mais precisa, compare o guia com uma nota curta no seu diário de sonhos. Anote a data, a emoção principal, a imagem mais forte e uma situação real que possa ecoar o sonho. Os padrões ficam mais claros ao longo de várias noites, principalmente nos sonhos recorrentes, nos pesadelos ou nos sonhos que aparecem em fases de estresse, provas, luto, mudanças nos relacionamentos ou trabalho criativo.',
      'Vá do geral para o específico: escolha primeiro um tema e depois abra a página do símbolo que corresponde ao detalhe de que você se lembra com mais clareza. Assim a interpretação fica ancorada no seu sonho e você evita impor um único significado fixo a todos os sonhos.'
    ]
  }
};

const CATEGORY_ORDER = ['nature', 'animals', 'body', 'places', 'objects', 'actions', 'people', 'celestial'];
const CATEGORY_COLORS = { nature: '#4ade80', animals: '#fbbf24', body: '#f87171', places: '#60a5fa', objects: '#c084fc', actions: '#fb923c', people: '#f472b6', celestial: '#818cf8' };
const SYMBOL_PATHS = siteConfig.symbolsPath;
const DICTIONARY_UI_COPY = {
  en: {
    categoriesShort: 'categories',
    quickBrowseHelp: 'Choose a category or use A-Z to jump straight to the right symbol.',
    clearSearch: 'Clear search',
    resultNames: ['result', 'results'],
    backToTop: 'Back to top',
    methodologyLink: 'How this catalog is maintained',
    storeCta: 'Install Noctalia free',
    detailsCta: 'See how Noctalia adds your context',
    platformNote: 'Android 13+ · Free account · Optional in-app purchases',
    proofItems: [
      { icon: 'mic-2', title: 'Voice or text', text: 'Capture a dream in seconds.' },
      { icon: 'sparkles', title: 'Personal reading', text: 'Symbols, emotions and context together.' },
      { icon: 'infinity', title: 'Unlimited saved dreams', text: 'With a free account.' },
    ],
    privacyLink: 'Read the privacy policy',
    viewSymbolCta: 'View symbol',
    relatedArticleLabel: 'Related article:',
    relatedGuideLabel: 'Related guide:',
  },
  fr: {
    categoriesShort: 'catégories',
    quickBrowseHelp: 'Choisissez une catégorie ou utilisez A-Z pour aller droit au bon symbole.',
    clearSearch: 'Vider la recherche',
    resultNames: ['résultat', 'résultats'],
    backToTop: 'Revenir en haut',
    methodologyLink: 'Comment ce catalogue est maintenu',
    storeCta: 'Installer Noctalia gratuitement',
    detailsCta: 'Voir comment Noctalia relie votre contexte',
    platformNote: 'Android 13+ · Compte gratuit · Achats intégrés facultatifs',
    proofItems: [
      { icon: 'mic-2', title: 'Enregistrement par voix ou texte', text: 'Capturez un rêve en quelques secondes.' },
      { icon: 'sparkles', title: 'Lecture personnelle', text: 'Symboles, émotions et contexte réunis.' },
      { icon: 'infinity', title: 'Rêves sans limite', text: 'Avec un compte gratuit.' },
    ],
    privacyLink: 'Lire la politique de confidentialité',
    viewSymbolCta: 'Voir le symbole',
    relatedArticleLabel: 'Article lié :',
    relatedGuideLabel: 'Guide lié :',
  },
  es: {
    categoriesShort: 'categorías',
    quickBrowseHelp: 'Elige una categoría o usa A-Z para ir directamente al símbolo adecuado.',
    clearSearch: 'Borrar búsqueda',
    resultNames: ['resultado', 'resultados'],
    backToTop: 'Volver arriba',
    methodologyLink: 'Cómo se mantiene este catálogo',
    storeCta: 'Instalar Noctalia gratis',
    detailsCta: 'Ver cómo Noctalia añade tu contexto',
    platformNote: 'Android 13+ · Cuenta gratuita · Compras opcionales en la app',
    proofItems: [
      { icon: 'mic-2', title: 'Voz o texto', text: 'Captura un sueño en segundos.' },
      { icon: 'sparkles', title: 'Interpretación personal', text: 'Símbolos, emociones y contexto unidos.' },
      { icon: 'infinity', title: 'Sueños sin límite', text: 'Con una cuenta gratuita.' },
    ],
    privacyLink: 'Leer la política de privacidad',
    viewSymbolCta: 'Ver el símbolo',
    relatedArticleLabel: 'Artículo relacionado:',
    relatedGuideLabel: 'Guía relacionada:',
  },
  de: {
    categoriesShort: 'Kategorien',
    quickBrowseHelp: 'Wähle eine Kategorie oder nutze A-Z, um direkt zum richtigen Symbol zu springen.',
    clearSearch: 'Suche löschen',
    resultNames: ['Treffer', 'Treffer'],
    backToTop: 'Nach oben',
    methodologyLink: 'So wird dieser Katalog gepflegt',
    storeCta: 'Bei Google Play installieren',
    detailsCta: 'So bezieht Noctalia deinen Kontext ein',
    platformNote: 'Android 13+ · Kostenloses Konto · Optionale In-App-Käufe',
    proofItems: [
      { icon: 'mic-2', title: 'Sprache oder Text', text: 'Erfasse einen Traum in Sekunden.' },
      { icon: 'sparkles', title: 'Persönliche Deutung', text: 'Symbole, Gefühle und Kontext zusammen.' },
      { icon: 'infinity', title: 'Unbegrenzt viele Träume', text: 'Mit einem kostenlosen Konto.' },
    ],
    privacyLink: 'Datenschutzerklärung lesen',
    viewSymbolCta: 'Symbol ansehen',
    relatedArticleLabel: 'Verwandter Artikel:',
    relatedGuideLabel: 'Passender Leitfaden:',
  },
  it: {
    categoriesShort: 'categorie',
    quickBrowseHelp: 'Scegli una categoria oppure usa A-Z per arrivare subito al simbolo giusto.',
    clearSearch: 'Cancella ricerca',
    resultNames: ['risultato', 'risultati'],
    backToTop: 'Torna su',
    methodologyLink: 'Come viene mantenuto questo catalogo',
    storeCta: 'Installa Noctalia gratis',
    detailsCta: 'Scopri come Noctalia usa il tuo contesto',
    platformNote: 'Android 13+ · Account gratuito · Acquisti in-app facoltativi',
    proofItems: [
      { icon: 'mic-2', title: 'Voce o testo', text: 'Cattura un sogno in pochi secondi.' },
      { icon: 'sparkles', title: 'Lettura personale', text: 'Simboli, emozioni e contesto insieme.' },
      { icon: 'infinity', title: 'Sogni senza limiti', text: 'Con un account gratuito.' },
    ],
    privacyLink: 'Leggi l’informativa sulla privacy',
    viewSymbolCta: 'Vedi il simbolo',
    relatedArticleLabel: 'Articolo correlato:',
    relatedGuideLabel: 'Guida correlata:',
  },
  'pt-br': {
    categoriesShort: 'categorias',
    quickBrowseHelp: 'Escolha uma categoria ou use o A-Z para ir direto ao símbolo certo.',
    clearSearch: 'Limpar a busca',
    resultNames: ['resultado', 'resultados'],
    backToTop: 'Voltar ao topo',
    methodologyLink: 'Como este catálogo é mantido',
    storeCta: 'Instalar o Noctalia grátis',
    detailsCta: 'Veja como o Noctalia usa o seu contexto',
    platformNote: 'Android 13+ · Conta gratuita · Compras opcionais no aplicativo',
    proofItems: [
      { icon: 'mic-2', title: 'Voz ou texto', text: 'Registre um sonho em segundos.' },
      { icon: 'sparkles', title: 'Leitura pessoal', text: 'Símbolos, emoções e contexto juntos.' },
      { icon: 'infinity', title: 'Registros de sonhos ilimitados', text: 'Com uma conta gratuita.' },
    ],
    privacyLink: 'Ler a política de privacidade',
    viewSymbolCta: 'Ver o símbolo',
    relatedArticleLabel: 'Artigo relacionado:',
    relatedGuideLabel: 'Guia relacionado:',
    alphabetLabel: 'Alfabeto',
  },
};

function readJson(fileName) {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, fileName), 'utf8'));
}

// The copy writes {symbolCount}; the number comes from the catalog, so it never goes stale.
function withSymbolCount(value, count) {
  if (typeof value === 'string') return value.replaceAll('{symbolCount}', String(count));
  if (Array.isArray(value)) return value.map((item) => withSymbolCount(item, count));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, withSymbolCount(item, count)]));
  }
  return value;
}

// The catalogs key Brazilian Portuguese as `pt`; aliasWebLocales gives each
// record a read-only `pt-br` alias, so `record[lang]` works for every guide
// language without copying or reshaping the data.
function readSymbolCatalog() {
  const catalog = readJson('dream-symbols.json');
  for (const symbol of catalog.symbols || []) aliasWebLocales(symbol);
  for (const category of Object.values(catalog.categories || {})) aliasWebLocales(category);
  return catalog;
}

function readCurationPages() {
  const pages = readJson('curation-pages.json').pages || [];
  for (const page of pages) {
    aliasWebLocales(page);
    aliasWebLocales(page.slugs);
  }
  return pages;
}

// Cached across the language builds — the extended catalog is several MB.
let EXTENDED_SYMBOLS_CACHE = null;
function readExtendedSymbols() {
  if (!EXTENDED_SYMBOLS_CACHE) {
    try {
      EXTENDED_SYMBOLS_CACHE = readJson('dream-symbols-extended.json').symbols || {};
    } catch {
      EXTENDED_SYMBOLS_CACHE = {};
    }
    for (const entry of Object.values(EXTENDED_SYMBOLS_CACHE)) aliasWebLocales(entry);
  }
  return EXTENDED_SYMBOLS_CACHE;
}

function readVersion() {
  return fs.readFileSync(path.join(DOCS_DIR, 'version.txt'), 'utf8').trim();
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function renderJsonLd(data) {
  return `    <script type="application/ld+json">\n${JSON.stringify(data, null, 4)
    .replace(/</g, '\\u003c')
    .split('\n')
    .map((line) => `        ${line}`)
    .join('\n')}\n    </script>`;
}

function homeUrl(lang) {
  return lang === 'en' ? DOMAIN : `${DOMAIN}/${lang}/`;
}

function homePath(lang) {
  return lang === 'en' ? '/' : `/${lang}/`;
}

function getManagedPagePath(entryId, lang, fallback = homePath(lang)) {
  return SITE_MANIFEST.collections?.pages?.entries?.[entryId]?.locales?.[lang]?.path || fallback;
}

const RELATED_ARTICLE_IDS = {
  'recurring-dreams-meaning': 'blog.recurring-dreams-meaning',
  'how-to-remember-dreams': 'blog.how-to-remember-dreams',
  'dream-journal-guide': 'blog.dream-journal-guide',
};

function resolveLocalizedRelatedArticleHref(lang, href) {
  const match = String(href || '').match(/\.\.\/blog\/([^/?#]+)/);
  if (!match) return href;

  const entryId = RELATED_ARTICLE_IDS[match[1]];
  if (!entryId) return href;

  const localizedPath = SITE_MANIFEST.collections?.blog?.entries?.[entryId]?.locales?.[lang]?.path;
  return localizedPath || href;
}

const GUIDE_HUB_MEANINGS_SLUGS = {
  en: 'dream-meanings',
  fr: 'signification-des-reves',
  es: 'significado-de-suenos',
  de: 'traumbedeutungen-interpretation-symbole',
  it: 'significati-dei-sogni-interpretazione-e-simboli'
};

// A blog card exists only where that language has the article: a language
// without a blog (pt-br) drops the card instead of linking elsewhere.
function guideHubBlogHref(lang, slugs) {
  return BLOG_LANGS.has(lang) && slugs[lang] ? `/${lang}/blog/${slugs[lang]}` : null;
}

function resolveGuideHubCardHref(lang, pages, card) {
  if (card.key === 'science') return guideHubBlogHref(lang, GUIDE_HUB_BLOG_SLUGS.sleepScience);
  if (card.key === 'journal') return guideHubBlogHref(lang, GUIDE_HUB_BLOG_SLUGS.journal);
  if (card.key === 'emotions') return guideHubBlogHref(lang, GUIDE_HUB_BLOG_SLUGS.emotions);
  if (card.key === 'interpretation') return guideHubBlogHref(lang, GUIDE_HUB_MEANINGS_SLUGS);
  if (card.key === 'spirituality') {
    const page = pages.find((candidate) => candidate.id === 'death-transformation-dreams') || pages[5] || pages[0];
    return `/${lang}/guides/${page.slugs[lang]}`;
  }
  const page = pages.find((candidate) => candidate.id === 'most-common-dream-symbols') || pages[0];
  return `/${lang}/guides/${page.slugs[lang]}`;
}

function renderHubBentoCard(lang, pages, card) {
  const href = resolveGuideHubCardHref(lang, pages, card);
  if (!href) return null;
  return `                <a href="${href}" class="guides-card" data-scene="${escapeHtml(card.key)}">
                    ${guideArt(card.key)}
                    <div class="guides-card-copy">
                        <span class="guides-card-kicker">${escapeHtml(card.label)}</span>
                        <h3 class="guides-card-title">${escapeHtml(card.title)}</h3>
                        <span class="guides-card-desc">${escapeHtml(card.desc)}</span>
                    </div>
                    <span class="guides-card-meta">
                        <i data-lucide="arrow-right" class="w-4 h-4"></i>
                    </span>
                </a>`;
}

function renderGuideDepthSection(lang) {
  const copy = GUIDE_HUB_DEPTH_COPY[lang] || GUIDE_HUB_DEPTH_COPY.en;
  return `            <section class="guides-depth" aria-labelledby="guidesDepthTitle">
                <h2 id="guidesDepthTitle">${escapeHtml(copy.title)}</h2>
                <div class="guides-depth-copy">
${copy.paragraphs.map((paragraph) => `                    <p>${escapeHtml(paragraph)}</p>`).join('\n')}
                </div>
            </section>`;
}

function renderGuideIntro({ hasRoute, routePath, locale }, ui, copy) {
  // Editions without an article archive still lead to their own thematic guides.
  if (!ui.questions) {
    return `<h1 id="guidesTitle" class="guides-title">${illuminatedTitle(copy.label)}</h1>
                <p class="guides-lede">${escapeHtml(ui.heroIntro)}</p>
                <div class="guide-actions">
                    <a href="${routePath('guide.dictionary')}" class="guides-dictionary-cta"><i data-lucide="book-open"></i>${escapeHtml(copy.openDictionary)}</a>
                    <a href="#guidesBento" class="guides-jump">${escapeHtml(ui.primaryCta)}<i data-lucide="arrow-down"></i></a>
                </div>`;
  }
  const links = Object.entries(ui.questions)
    .filter(([id]) => hasRoute(id))
    .map(([id, label]) => `<a href="${routePath(id)}">${escapeHtml(label)}<i data-lucide="arrow-up-right"></i></a>`);
  return `<span class="guides-kicker"><i data-lucide="moon"></i>${escapeHtml(ui.eyebrow)}</span>
                <h1 id="guidesTitle" class="guides-title">${escapeHtml(ui.title[0])} <em>${escapeHtml(ui.title[1])}</em></h1>
                <div class="guides-questions">${links.join('\n')}</div>
                <div class="guide-actions">
                    ${hasRoute('blog.index') ? `<a href="${routePath('blog.index')}" class="guides-jump">${escapeHtml(ui.allArticles)}<i data-lucide="arrow-right"></i></a>` : ''}
                    <a href="${routePath('guide.dictionary')}" class="guides-dictionary-cta"><i data-lucide="book-open"></i>${escapeHtml(locale.explore.dictionaryName)}</a>
                </div>`;
}

function generateHubPage(lang, t, pages, version) {
  const copy = COPY[lang];
  const ui = withSymbolCount(GUIDE_HUB_UI[lang] || GUIDE_HUB_UI.en, readSymbolCatalog().symbols.length);
  const currentPaths = Object.fromEntries(SUPPORTED_LANGS.map((candidate) => [candidate, `/${candidate}/guides/`]));
  const shellContext = createGuidesShellContext(lang, currentPaths, 'guides');
  const socialTitle = copy.title;
  const socialDescription = copy.desc;
  const pageIllustration = getPageIllustration('guide.index', lang, copy.label);
  const socialImage = pageIllustration
    ? `${DOMAIN}${pageIllustration.image.src}`
    : DEFAULT_SOCIAL_IMAGE;
  const socialImageWidth = pageIllustration?.image.width || 1200;
  const socialImageHeight = pageIllustration?.image.height || 630;
  const heroPicture = pageIllustration
    ? renderResponsivePicture(pageIllustration.registry, pageIllustration.ref, {
        figure: false,
        priority: true,
        sizes: '100vw',
        mobileSizes: '100vw',
      })
    : '';
  const cards = (GUIDE_HUB_BENTO_COPY[lang] || GUIDE_HUB_BENTO_COPY.en)
    .map((card) => renderHubBentoCard(lang, pages, card))
    .filter(Boolean)
    .join('\n');
  const itemList = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    numberOfItems: pages.length + 1,
    itemListElement: [
      { '@type': 'ListItem', position: 1, url: `${DOMAIN}/${lang}/guides/${t.dictionary_slug}`, name: copy.dictionary },
      ...pages.map((page, index) => ({ '@type': 'ListItem', position: index + 2, url: `${DOMAIN}/${lang}/guides/${page.slugs[lang]}`, name: page[lang].title })),
    ],
  };
  const collection = { '@context': 'https://schema.org', '@type': 'CollectionPage', name: copy.label, headline: copy.label, description: copy.desc, url: `${DOMAIN}/${lang}/guides/`, inLanguage: getLanguageTag(lang), ...(pageIllustration ? { primaryImageOfPage: { '@type': 'ImageObject', url: socialImage, width: socialImageWidth, height: socialImageHeight } } : {}) };
  const breadcrumb = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: t.home, item: homeUrl(lang) }, { '@type': 'ListItem', position: 2, name: copy.label, item: `${DOMAIN}/${lang}/guides/` }] };
  return `<!DOCTYPE html>
<html lang="${getLanguageTag(lang)}" class="scroll-smooth">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="theme-color" content="#0a0514">
    <title>${escapeHtml(copy.title)}</title>
    <meta name="description" content="${escapeHtml(copy.desc)}">
    <link rel="canonical" href="${DOMAIN}/${lang}/guides/">
${SUPPORTED_LANGS.map((targetLang) => `    <link rel="alternate" hreflang="${getLanguageTag(targetLang)}" href="${DOMAIN}/${targetLang}/guides/">`).join('\n')}
    <link rel="alternate" hreflang="x-default" href="${DOMAIN}/en/guides/">
    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
    <link rel="icon" href="/favicon.ico" type="image/x-icon" sizes="64x64 48x48 32x32 16x16">
    <link rel="icon" href="/favicon.png" type="image/png" sizes="192x192">
    <link rel="apple-touch-icon" href="/logo192.png" sizes="192x192">
${renderAhrefsAnalyticsScript()}
    <meta property="og:type" content="website">
    <meta property="og:title" content="${escapeHtml(socialTitle)}">
    <meta property="og:description" content="${escapeHtml(socialDescription)}">
    <meta property="og:url" content="${DOMAIN}/${lang}/guides/">
    <meta property="og:image" content="${socialImage}">
    <meta property="og:image:width" content="${socialImageWidth}">
    <meta property="og:image:height" content="${socialImageHeight}">
    <meta property="og:image:alt" content="${escapeHtml(pageIllustration?.ref.alt || copy.label)}">
    <meta property="og:site_name" content="Noctalia">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:site" content="@NoctaliaDreams">
    <meta name="twitter:title" content="${escapeHtml(socialTitle)}">
    <meta name="twitter:description" content="${escapeHtml(socialDescription)}">
    <meta name="twitter:image" content="${socialImage}">
    <meta name="twitter:image:alt" content="${escapeHtml(pageIllustration?.ref.alt || copy.label)}">
    <link rel="stylesheet" href="/css/styles.min.css?v=${version}">
    <link rel="stylesheet" href="/css/guides.css?v=${version}">
${renderViewTransitionHeadStyles()}
${renderJsonLd(collection)}
${renderJsonLd(itemList)}
${renderJsonLd(breadcrumb)}
</head>
<body class="bg-dream-dark text-white antialiased selection:bg-dream-salmon selection:text-dream-dark overflow-x-hidden">
    <div class="guides-page">
${renderNavigation(shellContext)}
    <main class="guides-shell">
        <section class="guides-hero" aria-labelledby="guidesTitle"${pageIllustration ? ' data-image-seo-hero="true"' : ''}>
${pageIllustration ? `            <figure class="guides-hero-illustration" data-image-seo-role="editorial" data-image-asset-id="${escapeHtml(pageIllustration.image.assetId)}">
                ${heroPicture}
                <figcaption>${escapeHtml(pageIllustration.ref.caption)}</figcaption>
            </figure>` : ''}
            ${guideOrbit()}
            <div class="guides-hero-copy">
                ${renderGuideIntro(shellContext, ui, copy)}
            </div>
        </section>
        <section id="guidesBento" class="guides-section">
            <h2 class="guides-section-title">${escapeHtml(ui.chooseTitle)}</h2>
            <div class="guides-bento">
${cards}
            </div>
            <div class="guides-trust" aria-label="${escapeHtml(ui.trustVerified)}">
                <div class="guides-trust-item">
                    <span class="guides-trust-icon"><i data-lucide="badge-check" class="w-5 h-5"></i></span>
                    <span><strong>${escapeHtml(ui.trustVerified)}</strong><span>${escapeHtml(ui.trustVerifiedDesc)}</span></span>
                </div>
                <div class="guides-trust-item">
                    <span class="guides-trust-icon"><i data-lucide="calendar-sync" class="w-5 h-5"></i></span>
                    <span><strong>${escapeHtml(ui.trustUpdated)}</strong><span>${escapeHtml(ui.trustUpdatedDesc)}</span></span>
                </div>
                <div class="guides-trust-item">
                    <span class="guides-trust-icon"><i data-lucide="compass" class="w-5 h-5"></i></span>
                    <span><strong>${escapeHtml(ui.trustAccessible)}</strong><span>${escapeHtml(ui.trustAccessibleDesc)}</span></span>
                </div>
            </div>
${renderGuideDepthSection(lang)}
        </section>
    </main>
${renderSharedFooter(shellContext)}
    </div>
    <script src="/js/site-shell.js?v=${version}" defer></script>
    <script src="/js/language-dropdown.js?v=${version}" defer></script>
    <script src="/js/mobile-menu.js?v=${version}" defer></script>
</body>
</html>`;
}

function renderSidebarHtml(lang, t, counts, letters) {
  const presentLetters = new Set(letters);
  const displayLetters = buildDisplayLetters(letters, lang);
  const catNames = t.category_names || {};
  const catSlugs = t.category_slugs || {};
  const heading = t.categories_heading || 'Categories';
  const symbolPath = SYMBOL_PATHS[lang];
  const catLinks = CATEGORY_ORDER.map(cat => {
    const name = catNames[cat] || cat;
    const slug = catSlugs[cat] || cat;
    const count = counts[cat] || 0;
    const color = CATEGORY_COLORS[cat];
    return `                        <a href="/${lang}/${symbolPath}/${slug}" class="sidebar-cat-link">
                            <span class="sidebar-cat-dot" style="background:${color}"></span>
                            ${escapeHtml(name)}
                            <span class="sidebar-cat-count">${count}</span>
                        </a>`;
  }).join('\n');
  const alphaLinks = displayLetters.map(l =>
    renderAlphaItem(l, presentLetters, 'sidebar-alpha-link', '                            ')
  ).join('\n');
  return `            <!-- dict-layout-open -->
            <div id="dictionaryLayout">
                <aside id="dictionarySidebar">
                    <div class="sidebar-section">
                        <div class="sidebar-heading">${escapeHtml(heading)}</div>
                        <div>
${catLinks}
                        </div>
                    </div>
                    <div class="sidebar-section">
                        <div class="sidebar-heading">A – Z</div>
                        <div class="sidebar-alpha-grid">
${alphaLinks}
                        </div>
                    </div>
                </aside>
                <div id="mainContentArea">
            <!-- /dict-layout-open -->`;
}

function renderMobilePillsHtml(lang, t, counts) {
  const catNames = t.category_names || {};
  const catSlugs = t.category_slugs || {};
  const symbolPath = SYMBOL_PATHS[lang];
  const pills = CATEGORY_ORDER.map(cat => {
    const name = catNames[cat] || cat;
    const slug = catSlugs[cat] || cat;
    const count = counts[cat] || 0;
    const color = CATEGORY_COLORS[cat];
    return `                    <a href="/${lang}/${symbolPath}/${slug}" class="cat-pill">
                        <span class="pill-dot" style="background:${color}"></span>
                        ${escapeHtml(name)}
                        <span class="pill-count">${count}</span>
                    </a>`;
  }).join('\n');
  return `            <!-- dict-pills -->
                <div id="mobilePills">
${pills}
                </div>
            <!-- /dict-pills -->`;
}

function renderMobileAlphaHtml(letters, lang) {
  const presentLetters = new Set(letters);
  const links = buildDisplayLetters(letters, lang).map(l =>
    renderAlphaItem(l, presentLetters, 'mobile-alpha-link', '                    ')
  ).join('\n');
  return `            <!-- dict-alpha-mobile -->
                <div id="mobileAlpha" role="navigation" aria-label="A – Z">
${links}
                </div>
            <!-- /dict-alpha-mobile -->`;
}

// Full A-Z scaffold for the alphabet bars: letters with no symbols render as
// disabled placeholders so the alphabet keeps a stable, scannable shape.
// Accented extras (FR É/Ê/Î, ES Á, DE Ü…) only appear when present.
const BASE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
function buildDisplayLetters(letters, lang) {
  return [...new Set([...BASE_ALPHABET, ...letters])].sort((a, b) => a.localeCompare(b, lang));
}
function renderAlphaItem(letter, presentLetters, cls, indent) {
  return presentLetters.has(letter)
    ? `${indent}<a href="#${letter}" class="${cls}" data-letter="${letter}">${letter}</a>`
    : `${indent}<span class="${cls} is-empty" aria-hidden="true">${letter}</span>`;
}

const OG_LOCALES = siteConfig.localeCodes;


function generateDictionaryPage(lang, t) {
  const copy = COPY[lang];
  const uiCopy = DICTIONARY_UI_COPY[lang] || DICTIONARY_UI_COPY.en;
  const version = readVersion();
  const dictContent = readJson('dictionary-content.json');
  const symbolsData = readSymbolCatalog();
  const dc = withSymbolCount(dictContent[lang], symbolsData.symbols.length);
  const i18n = readJson('symbol-i18n.json');
  const pages = readCurationPages();
  const symbolPath = SYMBOL_PATHS[lang];

  const canonical = `${DOMAIN}/${lang}/guides/${t.dictionary_slug}`;
  const guidesUrl = `${DOMAIN}/${lang}/guides/`;
  const canonicalPath = `/${lang}/guides/${t.dictionary_slug}`;
  const pageImageSet = IMAGE_SEO_REGISTRY
    ? getPageImageSet(IMAGE_SEO_REGISTRY, canonicalPath)
    : null;
  const pageImages = pageImageSet
    ? getPageResponsiveImages(IMAGE_SEO_REGISTRY, canonicalPath)
    : null;
  const dictionaryCopy = DICTIONARY_IMAGE_COPY[lang] || DICTIONARY_IMAGE_COPY.en;
  // Locales outside the image-SEO pilot still get its AVIF variants and the
  // 4:5 mobile crop: the hero is the mobile LCP element of every dictionary.
  const editorialImageRef = pageImageSet
    ? pageImageSet.images.editorial
    : IMAGE_SEO_REGISTRY?.assets[DICTIONARY_EDITORIAL_ASSET_ID]
      ? {
          assetId: DICTIONARY_EDITORIAL_ASSET_ID,
          aspect: '16x9',
          mobileAspect: '4x5',
          mobileBreakpoint: '1024px',
          mobileSizes: '100vw',
          alt: dictionaryCopy.alt,
        }
      : null;
  const editorialPicture = editorialImageRef
    ? renderResponsivePicture(IMAGE_SEO_REGISTRY, editorialImageRef, {
        figure: false,
        priority: true,
        sizes: '100vw',
      })
    : `<picture>
                        <source type="image/webp" srcset="/img/blog/dream-symbols-dictionary-480w.webp 480w, /img/blog/dream-symbols-dictionary-800w.webp 800w, /img/blog/dream-symbols-dictionary-1200w.webp 1200w" sizes="100vw">
                        <img src="/img/blog/dream-symbols-dictionary.webp" srcset="/img/blog/dream-symbols-dictionary-480w.webp 480w, /img/blog/dream-symbols-dictionary-800w.webp 800w, /img/blog/dream-symbols-dictionary-1200w.webp 1200w" sizes="100vw" width="1200" height="675" fetchpriority="high" decoding="async" alt="${escapeHtml(dictionaryCopy.alt)}">
                    </picture>`;
  const editorialCaption = pageImages?.editorial?.caption || dictionaryCopy.caption;
  const editorialAssetAttribute = pageImages?.editorial?.assetId
    ? ` data-image-asset-id="${escapeHtml(pageImages.editorial.assetId)}"`
    : '';
  const dictionaryHeroFigure = `<figure class="dictionary-hero-image" data-image-seo-role="editorial"${editorialAssetAttribute}>
                    ${editorialPicture}
                    <figcaption>${escapeHtml(editorialCaption)}</figcaption>
                </figure>`;
  // Real-text version of the reflection guide (h2 + steps) for every
  // language. The EN educational raster below stays as an illustration and
  // for the image-SEO contract; the text itself now lives in the DOM.
  const rg = dc.reflection_guide;
  const reflectionSection = rg ? `<section class="dictionary-reflection-guide glass-panel rounded-3xl" aria-labelledby="reflectionGuideTitle">
                    <p class="reflection-kicker">${escapeHtml(rg.kicker)}</p>
                    <h2 id="reflectionGuideTitle" class="font-serif text-dream-cream">${escapeHtml(rg.title)}</h2>
                    <p class="reflection-deck">${escapeHtml(rg.deck)}</p>
                    <ol class="reflection-steps">
${(rg.steps || []).map((step, index) => `                        <li class="reflection-step">
                            <span class="reflection-step-number" aria-hidden="true">${index + 1}</span>
                            <div class="reflection-step-body">
                                <strong>${escapeHtml(step.label)}</strong>
                                <span class="reflection-step-question">${escapeHtml(step.question)}</span>
                                <span class="reflection-step-prompt">${escapeHtml(step.prompt)}</span>
                            </div>
                        </li>`).join('\n')}
                    </ol>
                    <p class="reflection-footer">${escapeHtml(rg.footer)}</p>
                </section>` : '';
  const educationalFigure = pageImageSet && pageImages?.educational
    ? `<figure class="seo-image seo-image--educational dictionary-educational-image" data-image-seo-role="educational" data-image-asset-id="${escapeHtml(pageImages.educational.assetId)}">
                    ${renderResponsivePicture(IMAGE_SEO_REGISTRY, pageImageSet.images.educational, {
                      figure: false,
                      priority: false,
                      sizes: '(max-width: 640px) calc(100vw - 2.5rem), 920px',
                      mobileSizes: '(max-width: 640px) calc(100vw - 2.5rem), 640px',
                      describedBy: `image-caption-${String(pageImages.educational.assetId).replace(/[^a-z0-9]+/gi, '-')}`,
                    })}
                    <figcaption id="image-caption-${String(pageImages.educational.assetId).replace(/[^a-z0-9]+/gi, '-')}">${escapeHtml(pageImages.educational.caption)}</figcaption>
                </figure>`
    : '';
  const ogImage = pageImages?.editorial?.src
    ? `${DOMAIN}${pageImages.editorial.src}`
    : `${DOMAIN}/img/blog/dream-symbols-dictionary.webp`;
  const ogImageWidth = pageImages?.editorial?.width || 1200;
  const ogImageHeight = pageImages?.editorial?.height || 675;
  const pageTitle = normalizePageTitle(dc.page_title);

  const currentPaths = Object.fromEntries(
    SUPPORTED_LANGS.map((candidate) => [candidate, `/${candidate}/guides/${i18n[candidate].dictionary_slug}`])
  );

  const shellContext = createGuidesShellContext(lang, currentPaths, 'dictionary');
  const allSymbols = symbolsData.symbols || [];
  const {
    categoryCounts: counts,
    groups,
    letters,
    symbolAtlasPositions,
    symbolAtlasRows,
  } = prepareDictionarySymbols(allSymbols, lang);

  // ── Build category grid HTML ─────────────────────────────────────────
  const catGridCards = CATEGORY_ORDER.map((cat) => {
    const catName = (t.category_names || {})[cat] || cat;
    const catSlug = (t.category_slugs || {})[cat] || cat;
    const count = counts[cat] || 0;
    return `                    <a href="/${lang}/${symbolPath}/${catSlug}" class="category-browse-card" data-scene="${escapeHtml(cat)}">
                        ${guideArt(cat, '(max-width: 48rem) 80px, (max-width: 64rem) 24vw, 14vw')}
                        <span class="category-browse-meta">
                            <span class="category-browse-title">${escapeHtml(catName)}</span>
                            <span class="category-browse-count">${count} ${escapeHtml(t.symbols_in_category || 'symbols')}</span>
                        </span>
                    </a>`;
  }).join('\n');

  // ── Build symbol sections HTML ───────────────────────────────────────
  const extendedSymbols = readExtendedSymbols();
  const symbolsById = new Map(allSymbols.map((sym) => [sym.id, sym]));
  const symbolSectionsHtml = letters.map((letter) => {
    const syms = groups[letter];
    const cards = syms.map((sym) => {
      const s = sym[lang];
      const dataSymbol = escapeHtml(s.slug);
      const askText = s.askYourself?.[0] || '';
      // Extra search corpus (data-search): related-symbol names, variation
      // contexts and the reflection question, minus words already visible on
      // the card — lets queries like "ocean"/"nager" reach the right symbol.
      const knownWords = new Set(
        `${s.name} ${s.slug} ${s.shortDescription}`.toLowerCase().split(/[^\p{L}\p{N}]+/u)
      );
      const relatedNames = (sym.relatedSymbols || [])
        .map((id) => symbolsById.get(id)?.[lang]?.name)
        .filter(Boolean);
      const variationContexts = (extendedSymbols[sym.id]?.[lang]?.variations || [])
        .map((variation) => variation?.context)
        .filter(Boolean);
      // Preserve whole phrases so an exact scene can outrank incidental word matches.
      const aliases = dc.search_aliases?.[sym.id];
      const aliasAttribute = aliases?.length ? ` data-aliases="${escapeHtml(aliases.join('|'))}"` : '';
      const searchTerms = [...new Set(
        [...relatedNames, ...variationContexts, askText]
          .join(' ')
          .split(/\s+/)
          .filter((word) => word && !knownWords.has(word.toLowerCase()))
      )].join(' ');
      const catName = (t.category_names || {})[sym.category] || sym.category;
      const catColor = CATEGORY_COLORS[sym.category] || '#c084fc';
      const atlasPosition = symbolAtlasPositions.get(sym.id) || getSymbolAtlasPosition(0);
      const cardImage = resolveSymbolCardImage(
        sym.id,
        extendedSymbols[sym.id]?.[lang]?.illustration
      );
      const cardImageHtml = cardImage
        ? `<img class="symbol-card-image" src="${cardImage.src}"${cardImage.srcset ? ` srcset="${cardImage.srcset}"` : ''}${cardImage.sizes ? ` sizes="${cardImage.sizes}"` : ''} width="${cardImage.width}" height="${cardImage.height}" loading="lazy" decoding="async" alt="${escapeHtml(`${s.name} — ${SYMBOL_IMAGE_ALT_SUFFIX[lang] || SYMBOL_IMAGE_ALT_SUFFIX.en}`)}">`
        : `<span class="symbol-card-image" aria-hidden="true" style="--symbol-x:${atlasPosition.x};--symbol-y:${atlasPosition.y};--symbol-atlas-columns:${SYMBOL_ATLAS_COLUMNS};--symbol-atlas-rows:${symbolAtlasRows}"></span>`;
      const relatedGuidePage = sym.relatedGuide
        ? pages.find((page) => page.id === sym.relatedGuide)
        : null;
      const relatedGuideSlug = relatedGuidePage?.slugs?.[lang];
      const relatedGuideTitle = normalizePageTitle(relatedGuidePage?.[lang]?.title);
      const relatedArticle = BLOG_LANGS.has(lang) ? sym.relatedArticles?.[lang] : null;
      let relatedArticleHtml = '';
      if (relatedGuideSlug && relatedGuideTitle) {
        relatedArticleHtml = `
                                <a href="/${lang}/guides/${relatedGuideSlug}" class="symbol-card-related">
                                    <i data-lucide="book-open" class="symbol-card-related-icon" aria-hidden="true"></i>
                                    ${escapeHtml(`${uiCopy.relatedGuideLabel} ${relatedGuideTitle}`)}
                                </a>`;
      } else if (relatedArticle) {
        const relatedTitle = getBlogTitleBySlug(lang, relatedArticle);
        const relatedText = relatedTitle
          ? `${uiCopy.relatedArticleLabel} ${relatedTitle}`
          : (i18n[lang]?.read_article || 'Read article');
        relatedArticleHtml = `
                                <a href="/${lang}/blog/${relatedArticle}" class="symbol-card-related">
                                    <i data-lucide="book-open" class="symbol-card-related-icon" aria-hidden="true"></i>
                                    ${escapeHtml(relatedText)}
                                </a>`;
      }
      const cardLinksHtml = `
                            <div class="symbol-card-links">
                                <a href="/${lang}/${symbolPath}/${s.slug}" class="symbol-card-cta">
                                    ${escapeHtml(uiCopy.viewSymbolCta)}
                                    <i data-lucide="chevron-right" class="symbol-card-cta-icon" aria-hidden="true"></i>
                                </a>${relatedArticleHtml}
                            </div>`;
      // Avoid thousands of indentation-only text nodes across the full list.
      return `
                        <div class="symbol-card" data-symbol="${dataSymbol}" data-category="${escapeHtml(sym.category)}"${aliasAttribute}${searchTerms ? ` data-search="${escapeHtml(searchTerms)}"` : ''}>
                            <div class="symbol-card-image-layer">
                                ${cardImageHtml}
                            </div>
                            <div class="symbol-card-top">
                                <span class="symbol-card-tag">
                                    <span class="sidebar-cat-dot" style="background:${catColor}"></span>
                                    ${escapeHtml(catName)}
                                </span>
                                <span class="symbol-card-arrow" aria-hidden="true">↗</span>
                            </div>
                            <a href="/${lang}/${symbolPath}/${s.slug}" class="symbol-card-title-link"><h3 class="font-serif text-xl text-dream-cream mb-3">${escapeHtml(s.name)}</h3></a>
                            <p class="symbol-card-desc">${escapeHtml(s.shortDescription)}</p>
                            <div class="symbol-card-question">
                                <strong class="text-dream-salmon">${escapeHtml(dc.ask_yourself_label)}</strong> ${escapeHtml(askText)}
                            </div>
                            ${cardLinksHtml}
                        </div>`.trim().replace(/>\s+</g, '><');
    }).join('');
    return `                <section id="${letter}" class="mb-12" style="--symbol-cards: ${syms.length};">
                    <h2 class="font-serif text-2xl text-dream-salmon mb-6 flex items-center" aria-label="${escapeHtml(`${dc.section_heading} ${letter}`)}">
                        <span class="w-10 h-10 rounded-lg bg-dream-salmon/10 flex items-center justify-center" aria-hidden="true">${letter}</span>
                    </h2>
                    <div class="grid md:grid-cols-2 gap-4">${cards}
                    </div>
                </section>`;
  }).join('\n\n');

  // ── Build quick-browse letter links ──────────────────────────────────
  const presentLetters = new Set(letters);
  const displayLetters = buildDisplayLetters(letters, lang);
  const quickBrowseAlphaLinks = displayLetters.map((l) =>
    renderAlphaItem(l, presentLetters, 'letter-link text-sm', '                        ')
  ).join('\n');

  const heroCopy = {
    en: { atlas: 'Dream atlas', guide: dc.intro_paragraph },
    fr: { atlas: 'Atlas onirique', guide: 'Quelle image vous reste au réveil ? Retrouvez-la parmi {symbolCount} symboles.' },
    es: { atlas: 'Atlas onírico', guide: '¿Qué imagen recuerdas al despertar? Búscala entre {symbolCount} símbolos.' },
    de: { atlas: 'Traumatlas · kostenlos', guide: dc.intro_paragraph },
    it: { atlas: 'Atlante onirico', guide: dc.intro_paragraph },
    'pt-br': { atlas: 'Atlas onírico', guide: 'Que imagem ficou ao acordar? Encontre-a entre {symbolCount} símbolos.' },
  }[lang] || {};

  const suggestions = [['moon', 'moon'], ['key', 'key'], ['forest', 'trees']].map(([id, icon]) => {
    const name = symbolsById.get(id)[lang].name;
    return `<button class="dictionary-suggestion" type="button" aria-controls="symbolsList"><i data-lucide="${icon}" aria-hidden="true"></i>${escapeHtml(name)}</button>`;
  }).join('');

  // ── Build FAQ HTML ───────────────────────────────────────────────────
  const faqHtml = (dc.faq || []).map((item) =>
    `                    <details class="glass-panel rounded-xl p-4 group cursor-pointer">
                        <summary class="font-medium flex justify-between items-center text-dream-cream">
                            ${escapeHtml(item.q)}
                            <i data-lucide="chevron-down" class="w-5 h-5 transition-transform group-open:rotate-180 text-dream-salmon"></i>
                        </summary>
                        <p class="mt-4 text-sm text-gray-300 leading-relaxed">
                            ${escapeHtml(item.a)}
                        </p>
                    </details>`
  ).join('\n');

  // ── Build related articles HTML ──────────────────────────────────────
  const relatedHtml = (dc.related_articles || []).map((article) =>
    `                    <a href="${resolveLocalizedRelatedArticleHref(lang, article.href)}" class="glass-panel rounded-xl p-6 block hover:border-dream-salmon/30 border border-transparent transition-colors">
                        <span class="text-xs text-dream-salmon uppercase mb-2 block">${escapeHtml(article.tag)}</span>
                        <h3 class="font-serif text-lg text-dream-cream mb-2">${escapeHtml(article.title)}</h3>
                        <p class="text-sm text-gray-300">${escapeHtml(article.desc)}</p>
                    </a>`
  ).join('\n');

  const priorityLinks = Array.isArray(dc.priority_links) ? dc.priority_links : [];
  const priorityLinksHtml = priorityLinks.length ? `
            <section id="priorityLinksSection" class="quick-browse-panel dictionary-discovery-only glass-panel rounded-3xl mt-4" aria-label="${escapeHtml(dc.priority_links_heading || 'Priority symbols')}">
                <div class="quick-browse-copy">
                    <div>
                        <h2 class="font-serif text-xl md:text-2xl text-dream-cream flex items-center gap-3">
                            <i data-lucide="sparkles" class="w-5 h-5 text-dream-salmon"></i>
                            ${escapeHtml(dc.priority_links_heading || 'Priority symbols')}
                        </h2>
                    </div>
                    <p>${escapeHtml(dc.priority_links_intro || '')}</p>
                </div>
                <div class="guide-picks">
${priorityLinks.map((item) => `                    <a href="${escapeHtml(item.href)}" class="guide-pick">
                        ${priorityArt(item.href, lang, allSymbols)}
                        <span class="guide-pick-copy">
                            <span class="text-dream-cream font-serif text-lg block mb-2">${escapeHtml(item.label)}</span>
                            <span class="text-sm text-purple-200/70 leading-relaxed">${escapeHtml(item.desc || '')}</span>
                        </span>
                    </a>`).join('\n')}
                </div>
            </section>` : '';

  const productDetailsPath = getManagedPagePath('page.ai-dream-interpretation-app', lang);
  // No fallback: a language without the methodology page (pt-br) omits the link.
  const methodologyPath = getManagedPagePath('page.dream-content-methodology', lang, null);
  const privacyPath = getManagedPagePath('legal.privacy', lang);
  const conversionProofsHtml = (uiCopy.proofItems || []).map((item) => `
                    <li class="dictionary-proof-item">
                        <span class="dictionary-proof-icon" aria-hidden="true"><i data-lucide="${escapeHtml(item.icon)}" class="w-5 h-5"></i></span>
                        <span><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.text)}</span></span>
                    </li>`).join('');
  const conversionPanelHtml = `
            <section id="dictionaryConversion" class="dictionary-conversion dictionary-discovery-only" aria-labelledby="dictionaryConversionTitle">
                <div class="dictionary-conversion-copy">
                    <span class="dictionary-conversion-kicker">Noctalia · Android</span>
                    <h2 id="dictionaryConversionTitle">${escapeHtml(dc.cta_title || dc.analyze_heading)}</h2>
                    <p>${escapeHtml(dc.cta_subtitle || dc.analyze_text)}</p>
                    <div class="dictionary-conversion-actions">
                        <a${conversionLinkAttributes(currentPaths[lang], 'inline', 'play')} href="${getAndroidStoreUrl(lang)}" class="dictionary-store-cta" rel="nofollow noopener noreferrer" target="_blank">
                            ${escapeHtml(uiCopy.storeCta)} <i data-lucide="external-link" class="w-4 h-4"></i>
                        </a>
                        <a href="${escapeHtml(productDetailsPath)}" class="dictionary-details-cta">
                            ${escapeHtml(uiCopy.detailsCta)} <i data-lucide="arrow-right" class="w-4 h-4"></i>
                        </a>
                    </div>
                    <p class="dictionary-platform-note">${escapeHtml(uiCopy.platformNote)}</p>
                </div>
                <ul class="dictionary-proof-list">
${conversionProofsHtml}
                </ul>
                <div class="dictionary-conversion-links">${methodologyPath ? `
                    <a href="${escapeHtml(methodologyPath)}">${escapeHtml(uiCopy.methodologyLink)}</a>` : ''}
                    <a href="${escapeHtml(privacyPath)}">${escapeHtml(uiCopy.privacyLink)}</a>
                </div>
            </section>`;

  // ── Build JSON-LD ────────────────────────────────────────────────────
  const collection = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: pageTitle,
    headline: pageTitle,
    description: dc.meta_description,
    url: canonical,
    image: {
      '@type': 'ImageObject',
      url: ogImage,
      width: ogImageWidth,
      height: ogImageHeight,
    },
    primaryImageOfPage: {
      '@type': 'ImageObject',
      url: ogImage,
      width: ogImageWidth,
      height: ogImageHeight,
    },
    inLanguage: getLanguageTag(lang),
    isPartOf: { '@type': 'CollectionPage', name: copy.label, url: guidesUrl },
  };
  const faqPageLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: (dc.faq || []).map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
  };
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: t.home, item: homeUrl(lang) },
      { '@type': 'ListItem', position: 2, name: shellContext.locale.explore.guides, item: guidesUrl },
      { '@type': 'ListItem', position: 3, name: pageTitle, item: canonical },
    ],
  };

  // ── Build hreflang links ─────────────────────────────────────────────
  const hreflangLinks = SUPPORTED_LANGS.map((targetLang) =>
    `    <link rel="alternate" hreflang="${getLanguageTag(targetLang)}" href="${DOMAIN}/${targetLang}/guides/${i18n[targetLang].dictionary_slug}">`
  ).join('\n');

  // ── Build OG locale alternates ───────────────────────────────────────
  const ogLocaleAlts = SUPPORTED_LANGS
    .filter((l) => l !== lang)
    .map((l) => `    <meta property="og:locale:alternate" content="${OG_LOCALES[l]}">`)
    .join('\n');

  // ── Assemble full HTML ───────────────────────────────────────────────
  return `<!DOCTYPE html>
<html lang="${getLanguageTag(lang)}" class="scroll-smooth">

<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="theme-color" content="#0a0514">
    <title>${escapeHtml(dc.page_title)}</title>
    <meta name="description"
        content="${escapeHtml(dc.meta_description)}">
    <link rel="canonical" href="${canonical}">
${hreflangLinks}
    <link rel="alternate" hreflang="x-default" href="${DOMAIN}/en/guides/${i18n.en.dictionary_slug}">
    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
    <link rel="icon" href="/favicon.ico" type="image/x-icon" sizes="64x64 48x48 32x32 16x16">
    <link rel="icon" href="/favicon.png" type="image/png" sizes="192x192">

    <link rel="apple-touch-icon" href="/logo192.png" sizes="192x192">
${renderAhrefsAnalyticsScript()}
    <meta property="og:type" content="article">
    <meta property="og:title" content="${escapeHtml(dc.og_title)}">
    <meta property="og:description" content="${escapeHtml(dc.og_description)}">
    <meta property="og:url" content="${canonical}">
    <meta property="og:image" content="${ogImage}">
    <meta property="og:site_name" content="Noctalia">
    <meta property="og:image:width" content="${ogImageWidth}">
    <meta property="og:image:height" content="${ogImageHeight}">
    <meta property="og:image:alt" content="${escapeHtml(dictionaryCopy.alt)}">
    <meta property="og:locale" content="${OG_LOCALES[lang]}">
${ogLocaleAlts}
    <meta property="article:published_time" content="2025-01-06">
    <meta property="article:author" content="Noctalia">
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:site" content="@NoctaliaDreams">
    <meta name="twitter:title" content="${escapeHtml(dc.twitter_title)}">
    <meta name="twitter:description" content="${escapeHtml(dc.twitter_description)}">
    <meta name="twitter:image" content="${ogImage}">
    <meta name="twitter:image:alt" content="${escapeHtml(dictionaryCopy.alt)}">
    <!-- Compiled Tailwind CSS -->
    <link rel="stylesheet" href="/css/styles.min.css?v=${version}">
    <link rel="stylesheet" href="/css/dictionary.css?v=${version}">
${renderViewTransitionHeadStyles()}
${renderJsonLd(collection)}

${renderJsonLd(faqPageLd)}

${renderJsonLd(breadcrumb)}
</head>

<body class="dictionary-page antialiased selection:bg-dream-salmon selection:text-dream-dark">

    <!-- Navbar -->
${renderNavigation(shellContext)}

    <main class="dictionary-main">
        <div class="dictionary-shell mx-auto">

            <!-- Breadcrumb -->
            <nav class="text-sm text-purple-200/75 mb-8" aria-label="Breadcrumb">
                <ol class="flex items-center gap-2 flex-wrap" itemscope itemtype="https://schema.org/BreadcrumbList">
                    <li itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem"><a href="${homePath(lang)}" itemprop="item" class="hover:text-dream-salmon transition-colors"><span itemprop="name">${escapeHtml(t.home)}</span></a><meta itemprop="position" content="1"></li>
                    <li class="text-purple-400">/</li>
                    <li itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem"><a href="/${lang}/guides/" itemprop="item" class="hover:text-dream-salmon transition-colors"><span itemprop="name">${escapeHtml(shellContext.locale.explore.guides)}</span></a><meta itemprop="position" content="2"></li>
                    <li class="text-purple-400">/</li>
                    <li itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem"><a href="/${lang}/guides/${t.dictionary_slug}" itemprop="item" class="text-dream-cream"><span itemprop="name">${escapeHtml(pageTitle)}</span></a><meta itemprop="position" content="3"></li>
                </ol>
            </nav>

            <!-- Header -->
            <header class="dictionary-header" data-image-seo-hero="true">
                <div class="dictionary-hero-copy">
                    <span class="dictionary-hero-kicker">${escapeHtml(heroCopy.atlas)}</span>
                    <h1>${illuminatedTitle(dc.h1_text)}</h1>
                    <p class="dictionary-hero-intro">${escapeHtml(withSymbolCount(heroCopy.guide, allSymbols.length))}</p>

                    <!-- Hero search -->
                    <div id="heroSearchShell" class="relative w-full">
                        <div class="dictionary-hero-search-input">
                            <i data-lucide="search" class="dictionary-search-icon"></i>
                            <input type="text" id="heroSearch" placeholder="${escapeHtml(dc.hero_search_placeholder)}"
                                aria-label="${escapeHtml(dc.hero_search_placeholder)}"
                                aria-controls="symbolsList" class="hero-search">
                        </div>
                        <button type="button" id="heroSearchClear" class="search-clear" aria-label="${escapeHtml(uiCopy.clearSearch)}" title="${escapeHtml(uiCopy.clearSearch)}" hidden>
                            <i data-lucide="x" class="w-4 h-4"></i>
                        </button>
                    </div>
                    <div class="dictionary-suggestions" hidden>${suggestions}</div>
                </div>
${dictionaryHeroFigure}
                ${guideOrbit(true)}
            </header>

            <!-- dict-no-results -->
            <div id="noResults" style="display:none" class="text-center py-16 text-purple-200/60">
                <i data-lucide="search-x" class="w-12 h-12 mx-auto mb-4 opacity-40"></i>
                <p class="text-lg">${escapeHtml(dc.no_results_text)} &laquo;<span id="noResultsQuery"></span>&raquo;</p>
            </div>
            <!-- /dict-no-results -->

${renderMobilePillsHtml(lang, t, counts)}

${renderMobileAlphaHtml(letters, lang)}

<!-- Sticky Search + Alphabet bar (above categories) -->
            <div id="stickyBar">
                <div class="sb-inner">
                    <!-- Compact search -->
                    <div class="sb-search">
                        <i data-lucide="search" class="dictionary-search-icon"></i>
                        <input type="text" id="stickySearch" placeholder="${escapeHtml(dc.sticky_search_placeholder)}"
                            aria-label="${escapeHtml(dc.sticky_search_placeholder)}"
                            aria-controls="symbolsList" class="search-input">
                        <button type="button" id="stickySearchClear" class="search-clear" aria-label="${escapeHtml(uiCopy.clearSearch)}" title="${escapeHtml(uiCopy.clearSearch)}" hidden>
                            <i data-lucide="x" class="w-4 h-4"></i>
                        </button>
                    </div>
                    <div id="stickySearchStatus" class="sticky-status" hidden>
                        <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                        <span id="stickySearchStatusText" role="status" aria-live="polite" aria-atomic="true"></span>
                    </div>
                    <!-- Back to top -->
                    <button id="backToTop" aria-label="${escapeHtml(uiCopy.backToTop)}" title="${escapeHtml(uiCopy.backToTop)}" style="display:none">
                        <i data-lucide="arrow-up" class="w-4 h-4"></i>
                    </button>
                </div>
            </div>

            <!-- Browse by Category -->
${renderSidebarHtml(lang, t, counts, letters)}
            <section id="categoryGridSection" class="quick-browse-panel glass-panel rounded-3xl">
                <div class="quick-browse-alpha letter-nav" aria-label="${escapeHtml(uiCopy.alphabetLabel || 'Alphabet')}">
${quickBrowseAlphaLinks}
                </div>
                <div class="quick-browse-copy">
                    <div>
                        <h2 class="font-serif text-xl md:text-2xl text-dream-cream flex items-center gap-3">
                            <i data-lucide="grid-3x3" class="w-5 h-5 text-dream-salmon"></i>
                            ${escapeHtml(dc.browse_by_category)}
                        </h2>
                    </div>
                    <p>${escapeHtml(uiCopy.quickBrowseHelp)}</p>
                </div>
                <div class="category-browse-grid">
${catGridCards}
                </div>
            </section>
${priorityLinksHtml}
            <div id="searchFeedback" class="search-feedback" hidden>
                <span id="searchFeedbackText" class="search-feedback-text" role="status" aria-live="polite" aria-atomic="true"></span>
                <button type="button" id="searchFeedbackClear" class="search-feedback-clear">${escapeHtml(uiCopy.clearSearch)}</button>
            </div>

            <!-- Symbols Dictionary -->
            <div id="symbolsList">
${symbolSectionsHtml}

            </div>
<!-- dict-layout-close -->
                </div><!-- /mainContentArea -->
            </div><!-- /dictionaryLayout -->
            <!-- /dict-layout-close -->

            <div id="dictionary-grid" class="dictionary-discovery-only">
${reflectionSection}
${educationalFigure}
            </div>
${conversionPanelHtml}
            <!-- FAQ Section (before CTA to address objections first) -->
            <section class="dictionary-faq-section mt-16 mx-auto">
                <h2 class="font-serif text-2xl text-dream-cream mb-8">${escapeHtml(dc.faq_title)}</h2>
                <div class="space-y-4">
${faqHtml}
                </div>
            </section>

            <!-- CTA Section -->
            <aside class="dictionary-final-cta text-center">
                <h3 class="font-serif text-2xl md:text-3xl mb-4 text-dream-cream">${escapeHtml(dc.analyze_heading)}</h3>
                <p class="text-purple-200/70 mb-6 max-w-lg mx-auto">
                    ${escapeHtml(dc.analyze_text)}
                </p>
                <div class="dictionary-conversion-actions justify-center">
                    <a${conversionLinkAttributes(currentPaths[lang], 'final', 'play')} href="${getAndroidStoreUrl(lang)}" class="dictionary-store-cta" rel="nofollow noopener noreferrer" target="_blank">
                        ${escapeHtml(uiCopy.storeCta)} <i data-lucide="external-link" class="w-4 h-4"></i>
                    </a>
                    <a href="${escapeHtml(productDetailsPath)}" class="dictionary-details-cta">
                        ${escapeHtml(uiCopy.detailsCta)} <i data-lucide="arrow-right" class="w-4 h-4"></i>
                    </a>
                </div>
                <p class="dictionary-platform-note">${escapeHtml(uiCopy.platformNote)}</p>
            </aside>

${relatedHtml ? `            <!-- Related Articles -->
            <section class="dictionary-related-section mt-16 mx-auto">
                <h2 class="font-serif text-2xl text-dream-cream mb-8">${escapeHtml(dc.related_heading)}</h2>
                <div class="grid sm:grid-cols-2 md:grid-cols-3 gap-6">
${relatedHtml}
                </div>
            </section>
` : ''}
        </div>
    </main>

    <!-- Footer -->
${renderSharedFooter(shellContext)}

    <script>
        document.addEventListener('DOMContentLoaded', () => {
            const navbar = document.getElementById('navbar');
            const stickyBar = document.getElementById('stickyBar');
            const listSections = document.querySelectorAll('#symbolsList > section');
            const mobile = window.matchMedia('(max-width: 767px)');
            let navbarTransitionFrame = 0;
            let sectionScrollOffset = 0;
            let stickyBarTop = 0;

            function updateSectionScrollOffset() {
                if (!stickyBar) return;
                const navbarBottom = navbar?.getBoundingClientRect().bottom || 0;
                const stickyTop = Math.ceil(Math.max(0, navbarBottom) + 12);
                const stickyHeight = stickyBar.classList.contains('sb-visible') ? stickyBar.getBoundingClientRect().height : 0;
                const offset = Math.ceil(stickyTop + stickyHeight + 16);
                if (stickyBarTop !== stickyTop) {
                    stickyBarTop = stickyTop;
                    stickyBar.style.setProperty('--sticky-bar-top', stickyTop + 'px');
                }
                if (sectionScrollOffset !== offset) {
                    sectionScrollOffset = offset;
                    document.documentElement.style.setProperty('--dictionary-scroll-offset', offset + 'px');
                }
            }

            if (navbar) {
                const trackNavbarTransition = () => {
                    updateSectionScrollOffset();
                    navbarTransitionFrame = window.requestAnimationFrame(trackNavbarTransition);
                };
                const stopNavbarTransitionTracking = (event) => {
                    if (event.propertyName !== 'transform') return;
                    if (navbarTransitionFrame) window.cancelAnimationFrame(navbarTransitionFrame);
                    navbarTransitionFrame = 0;
                    updateSectionScrollOffset();
                };
                navbar.addEventListener('transitionrun', (event) => {
                    if (event.propertyName !== 'transform' || navbarTransitionFrame) return;
                    trackNavbarTransition();
                });
                navbar.addEventListener('transitionend', stopNavbarTransitionTracking);
                navbar.addEventListener('transitioncancel', stopNavbarTransitionTracking);
            }

            // The full dictionary is already rendered. Only read and index the
            // cards if the visitor uses the search, then reuse them on each key.
            ${renderDictionarySearchScript()}
            const noResults = document.getElementById('noResults');
            const noResultsQuery = document.getElementById('noResultsQuery');
            let searchSections;
            let previousQuery = '';

            function prepareSearchIndex() {
                if (searchSections) return;
                searchSections = Array.from(listSections, section => ({
                    element: section,
                    score: null,
                    cards: Array.from(section.querySelectorAll('.symbol-card'), card => ({
                        element: card,
                        score: null,
                        entry: indexDictionaryEntry({
                            title: card.querySelector('h3')?.textContent,
                            slug: card.dataset.symbol,
                            aliases: card.dataset.aliases?.split('|'),
                            content: (card.querySelector('p')?.textContent || '') + ' ' + (card.dataset.search || ''),
                        }),
                    })),
                }));
            }

            // null restores document order, Infinity hides a non-match.
            function updateRank(item, score, position) {
                if (item.score === score) return;
                item.score = score;
                const ranked = Number.isFinite(score);
                item.element.style.display = score === Infinity ? 'none' : '';
                item.element.style.order = ranked ? String(score * 1000 + position) : '';
                if (item.entry) {
                    if (ranked) item.element.dataset.searchScore = String(score);
                    else delete item.element.dataset.searchScore;
                }
            }

            function filterSymbols(query) {
                const prepared = prepareDictionaryQuery(query, previousQuery);
                previousQuery = prepared.text;
                prepareSearchIndex();
                let visibleCount = 0;
                searchSections.forEach((section, sectionIndex) => {
                    if (prepared.narrows && section.score === Infinity) return;
                    let bestScore = Infinity;
                    section.cards.forEach((card, cardIndex) => {
                        const score = prepared.text ? scoreIndexedDictionaryEntry(prepared, card.entry, card.score) : null;
                        updateRank(card, score, cardIndex);
                        if (score !== Infinity) visibleCount += 1;
                        if (score !== null) bestScore = Math.min(bestScore, score);
                    });
                    updateRank(section, prepared.text ? bestScore : null, sectionIndex);
                });
                noResults.style.display = visibleCount ? 'none' : 'block';
                return visibleCount;
            }

            // Hero search + sticky bar show/hide
            const heroSearch = document.getElementById('heroSearch');
            const stickySearch = document.getElementById('stickySearch');
            const heroSearchClear = document.getElementById('heroSearchClear');
            const stickySearchClear = document.getElementById('stickySearchClear');
            // Keep the full label (including examples) for assistive technology.
            function sizeSearchPrompts() {
                for (const field of [heroSearch, stickySearch]) {
                    const prompt = field.getAttribute('aria-label');
                    field.placeholder = mobile.matches ? prompt.split(' (')[0] : prompt;
                }
            }
            sizeSearchPrompts();
            mobile.addEventListener('change', sizeSearchPrompts);
            const heroHeader = heroSearch.closest('header');
            const categoryGridSection = document.getElementById('categoryGridSection');
            const searchFeedback = document.getElementById('searchFeedback');
            const searchFeedbackText = document.getElementById('searchFeedbackText');
            const searchFeedbackClear = document.getElementById('searchFeedbackClear');
            const stickySearchStatus = document.getElementById('stickySearchStatus');
            const stickySearchStatusText = document.getElementById('stickySearchStatusText');
            const discoveryOnlySections = document.querySelectorAll('.dictionary-discovery-only');
            const symbolsListEl = document.getElementById('symbolsList');
            let revealSearchAreaTimer = null;
            let letterNavigationTimer = null;
            const resultNames = ${JSON.stringify(uiCopy.resultNames)};
            const plurals = new Intl.PluralRules(document.documentElement.lang);
            function buildSearchStatus(query, count) {
                const word = resultNames[plurals.select(count) === 'one' ? 0 : 1];
                return \`« \${query} » · \${count} \${word}\`;
            }

            function revealSearchArea() {
                if (!mobile.matches || !searchFeedback || searchFeedback.hidden) return;
                const top = searchFeedback.getBoundingClientRect().top;
                const visibleHeight = window.visualViewport?.height || window.innerHeight;
                const threshold = Math.min(window.innerHeight, visibleHeight) * 0.44;
                if (top > threshold || top < 0) {
                    const keyboardLift = Math.max(0, window.innerHeight - visibleHeight);
                    const nextTop = top + window.scrollY - sectionScrollOffset - Math.min(keyboardLift, 220);
                    window.scrollTo({ top: Math.max(nextTop, 0), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
                }
            }

            function setSearchValue(nextValue, source = 'hero') {
                if (heroSearch.value !== nextValue) heroSearch.value = nextValue;
                if (stickySearch.value !== nextValue) stickySearch.value = nextValue;
                const hasValue = nextValue.trim().length > 0;
                const mobileSearch = hasValue && mobile.matches;
                const wasMobileSearch = document.body.classList.contains('dictionary-search-active');
                const toggledSearch = stickyBar.classList.contains('search-active') !== hasValue;

                if (toggledSearch) {
                    if (heroSearchClear) heroSearchClear.hidden = !hasValue;
                    if (stickySearchClear) stickySearchClear.hidden = !hasValue;
                }
                if (mobileSearch && !wasMobileSearch) stickyBar.classList.add('sb-visible');
                // Focus before filtering, otherwise focus forces a layout of
                // the new results. Subsequent keys already go to this field.
                if (mobileSearch && source === 'hero' && document.activeElement === heroSearch) {
                    stickySearch.focus({ preventScroll: true });
                    stickySearch.setSelectionRange(nextValue.length, nextValue.length);
                }
                const visibleCount = filterSymbols(nextValue);
                if (toggledSearch) {
                    if (categoryGridSection) categoryGridSection.hidden = hasValue;
                    discoveryOnlySections.forEach((section) => {
                        section.hidden = hasValue;
                    });
                    if (searchFeedback) searchFeedback.hidden = !hasValue;
                    if (stickySearchStatus) stickySearchStatus.hidden = !hasValue;
                    stickyBar.classList.toggle('search-active', hasValue);
                }
                document.body.classList.toggle('dictionary-search-active', mobileSearch);
                // Keep the full query in both inputs and the filter, not in the two summaries.
                const characters = Array.from(nextValue);
                const preview = characters.length > 48 ? characters.slice(0, 48).join('') + '…' : nextValue;
                if (!visibleCount) noResultsQuery.textContent = preview;
                const status = hasValue ? buildSearchStatus(preview, visibleCount) : '';
                if (searchFeedbackText) searchFeedbackText.textContent = status;
                if (stickySearchStatusText) stickySearchStatusText.textContent = status;

                // On mobile the status is outside the bar. Its height stays
                // constant while typing, so avoid a layout read on each key.
                // Read the new geometry at the next paint instead of forcing
                // synchronous layout of the results during the input event.
                if (mobileSearch !== wasMobileSearch) window.requestAnimationFrame(syncStickyBarVisibility);
                window.clearTimeout(revealSearchAreaTimer);
                if (mobileSearch && source !== 'restore') revealSearchAreaTimer = window.setTimeout(revealSearchArea, 180);
            }

            function syncStickyBarVisibility() {
                if (!heroHeader || !stickyBar) return;
                if (document.body.classList.contains('dictionary-search-active')
                    || document.body.classList.contains('dictionary-letter-navigation')) {
                    stickyBar.classList.add('sb-visible');
                    updateSectionScrollOffset();
                    return;
                }
                const navbarHeight = navbar?.getBoundingClientRect().height || 0;
                const listRect = symbolsListEl.getBoundingClientRect();
                const revealBoundary = mobile.matches ? listRect.top : heroHeader.getBoundingClientRect().bottom;
                const shouldShow = revealBoundary <= navbarHeight + 24 && listRect.bottom > navbarHeight + 80;
                stickyBar.classList.toggle('sb-visible', shouldShow);
                updateSectionScrollOffset();
            }

            const suggestions = document.querySelector('.dictionary-suggestions');
            suggestions.hidden = false;
            suggestions.addEventListener('click', event => {
                const button = event.target.closest('.dictionary-suggestion');
                if (!button) return;
                setSearchValue(button.textContent.trim(), 'suggestion');
                // The mobile header collapses on search. Keep focus in the
                // results without summoning the keyboard for a preset.
                if (mobile.matches) searchFeedbackClear.focus({ preventScroll: true });
            });
            heroSearch.addEventListener('focus', prepareSearchIndex, { once: true });
            stickySearch.addEventListener('focus', prepareSearchIndex, { once: true });
            heroSearch.addEventListener('input', (e) => {
                setSearchValue(e.target.value, 'hero');
            });
            stickySearch.addEventListener('input', (e) => {
                setSearchValue(e.target.value, 'sticky');
            });
            heroSearchClear?.addEventListener('click', () => {
                setSearchValue('', 'hero');
                heroSearch.focus({ preventScroll: true });
            });
            stickySearchClear?.addEventListener('click', () => {
                setSearchValue('', 'sticky');
                syncStickyBarVisibility();
                if (stickyBar?.classList.contains('sb-visible')) {
                    stickySearch.focus({ preventScroll: true });
                } else {
                    heroSearch.focus({ preventScroll: true });
                }
            });
            searchFeedbackClear?.addEventListener('click', () => {
                setSearchValue('', 'hero');
                heroSearch.focus({ preventScroll: true });
            });
            // Back can restore form values after DOMContentLoaded without firing input.
            // Read them after the history traversal and leave the browser's scroll position alone.
            window.addEventListener('pageshow', () => {
                window.requestAnimationFrame(() => {
                    const value = heroSearch.value || stickySearch.value;
                    if (value && !stickyBar.classList.contains('search-active')) setSearchValue(value, 'restore');
                });
            });

            // Letter sections use content-visibility: auto, so the ones the
            // scroll passes take their real height only once rendered and the
            // smooth scroll can stop short or overshoot. Re-align when it ends.
            let letterAlignToken = 0;
            function alignLetterTarget(target) {
                const token = ++letterAlignToken;
                const align = (triesLeft) => {
                    if (token !== letterAlignToken) return;
                    const delta = target.getBoundingClientRect().top - sectionScrollOffset;
                    if (Math.abs(delta) <= 2 || triesLeft === 0) return;
                    window.scrollBy({ top: delta, behavior: 'instant' });
                    window.requestAnimationFrame(() => window.requestAnimationFrame(() => align(triesLeft - 1)));
                };
                let started = false;
                const start = () => {
                    if (started) return;
                    started = true;
                    window.removeEventListener('scrollend', start);
                    align(4);
                    // Correcting upward reveals the navbar (0.3s), which pushes the sticky bar down.
                    window.setTimeout(() => align(2), 400);
                };
                window.addEventListener('scrollend', start, { once: true });
                window.setTimeout(start, 1000);
            }

            // ── Smooth scroll for letter navigation ───────────────────────
            const linksByLetter = new Map();
            let activeLetter = null;
            document.querySelectorAll('.letter-link[href], .sidebar-alpha-link[href], .mobile-alpha-link[href]').forEach(link => {
                const letter = link.dataset.letter;
                if (!linksByLetter.has(letter)) linksByLetter.set(letter, []);
                linksByLetter.get(letter).push(link);
                link.addEventListener('click', (e) => {
                    e.preventDefault();
                    const wasSearchActive = document.body.classList.contains('dictionary-search-active');
                    if (wasSearchActive) {
                        setSearchValue('', 'sticky');
                    }
                    const target = document.querySelector(link.getAttribute('href'));
                    const scrollToTarget = () => {
                        if (!target) return;
                        document.body.classList.add('dictionary-letter-navigation');
                        stickyBar?.classList.add('sb-visible');
                        updateSectionScrollOffset();
                        setActiveAlpha(link.dataset.letter);
                        target.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
                        alignLetterTarget(target);
                        if (letterNavigationTimer) window.clearTimeout(letterNavigationTimer);
                        letterNavigationTimer = window.setTimeout(() => {
                            document.body.classList.remove('dictionary-letter-navigation');
                            syncStickyBarVisibility();
                            letterNavigationTimer = null;
                        }, 1200);
                    };
                    if (wasSearchActive) {
                        window.requestAnimationFrame(() => window.requestAnimationFrame(scrollToTarget));
                    } else {
                        scrollToTarget();
                    }
                });
            });

            // The three alphabet bars change only when we cross a letter.
            function setActiveAlpha(letter) {
                if (activeLetter === letter) return;
                linksByLetter.get(activeLetter)?.forEach(link => {
                    link.classList.remove('alpha-active');
                    link.removeAttribute('aria-current');
                });
                linksByLetter.get(letter)?.forEach(link => {
                    link.classList.add('alpha-active');
                    link.setAttribute('aria-current', 'true');
                });
                activeLetter = letter;
            }

            const backToTop = document.getElementById('backToTop');
            function syncNavigation() {
                syncStickyBarVisibility();
                let letter = listSections[0]?.id;
                for (let i = listSections.length - 1; i >= 0; i--) {
                    const section = listSections[i];
                    if (section.style.display === 'none') continue;
                    if (section.getBoundingClientRect().top <= sectionScrollOffset + 48) {
                        letter = section.id;
                        break;
                    }
                }
                setActiveAlpha(letter);
                const display = window.scrollY > 400 ? 'flex' : 'none';
                if (backToTop.style.display !== display) backToTop.style.display = display;
            }
            syncNavigation();
            window.addEventListener('scroll', syncNavigation, { passive: true });
            window.addEventListener('resize', syncNavigation);
            backToTop.addEventListener('click', () => {
                window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
            });
        });
    </script>
    <script src="/js/site-shell.js?v=${version}" defer></script>
    <script src="/js/language-dropdown.js?v=${version}" defer></script>
    <script src="/js/mobile-menu.js?v=${version}" defer></script>
</body>
</html>`;
}

function main() {
  const version = readVersion();
  const i18n = readJson('symbol-i18n.json');
  const pages = readCurationPages();
  let hubs = 0;
  let dictionaries = 0;
  for (const lang of SUPPORTED_LANGS) {
    const hubPath = path.join(DOCS_DIR, lang, 'guides', 'index.html');
    if (!DRY_RUN) fs.mkdirSync(path.dirname(hubPath), { recursive: true });
    const hubResult = materializeGeneratedPage({
      filePath: hubPath,
      renderedHtml: generateHubPage(lang, i18n[lang], pages, version),
      finalizeHtml: finalizeSiteHtml,
      dryRun: DRY_RUN,
    });
    if (hubResult.changed) {
      hubs += 1;
      console.log(`${DRY_RUN ? 'Would generate' : 'Generated'} docs/${lang}/guides/index.html`);
    }
    const dictPath = path.join(DOCS_DIR, lang, 'guides', `${i18n[lang].dictionary_slug}.html`);
    const dictionaryResult = materializeGeneratedPage({
      filePath: dictPath,
      renderedHtml: generateDictionaryPage(lang, i18n[lang]),
      finalizeHtml: finalizeSiteHtml,
      dryRun: DRY_RUN,
    });
    if (dictionaryResult.changed) {
      dictionaries += 1;
      console.log(`${DRY_RUN ? 'Would generate' : 'Generated'} docs/${lang}/guides/${i18n[lang].dictionary_slug}.html`);
    }
  }
  console.log(`[build-guides-pages] mode=${DRY_RUN ? 'dry-run' : 'write'} hubPages=${hubs} dictionaryPages=${dictionaries}`);
}

if (require.main === module) main();
