const { getCollectionLanguages, siteConfig } = require('./docs-site-config');

// Seules les pages de lecture de la même langue : ni accueil et son film, ni compte, ni application, ni boutiques.
function nextPagePatterns(lang) {
  const paths = { blog: 'blog', guides: 'guides', symbols: siteConfig.symbolsPath[lang] };
  return Object.keys(paths)
    .filter((collection) => getCollectionLanguages(collection).includes(lang))
    .map((collection) => `/${lang}/${paths[collection]}/*`);
}

// Écartés : la page courante, et les liens à fragment. L'atlas ouvert par #atlas lit history.length pour
// proposer « Retour » ; dans une page préparée d'avance, il vaut toujours 1.
const SKIPPED_LINKS = '[href*="#"], [aria-current="page"]';

// Tant que la page préparée n'est pas ouverte : ses animations d'arrivée sont figées (is-prerendering,
// system/base.css) et ses mesures d'audience retenues, par les deux voies d'envoi. La balise que Cloudflare
// ajoute au bord compterait sinon une visite dès la préparation. Aucun script du site n'utilise ces voies.
const HOLD_UNTIL_OPENED = 'document.prerendering&&function(c,q){' +
  "c.add('is-prerendering');" +
  'function hold(o,k){var f=o[k];' +
  'o[k]=function(){return q.push([f,this,arguments])>0};' +
  "document.addEventListener('prerenderingchange',function(){o[k]=f},{once:true})}" +
  "hold(XMLHttpRequest.prototype,'send');hold(Navigator.prototype,'sendBeacon');" +
  "document.addEventListener('prerenderingchange',function(){c.remove('is-prerendering');" +
  'q.forEach(function(a){a[0].apply(a[1],a[2])})},{once:true})' +
  '}(document.documentElement.classList,[])';

// À l'appui (« conservative »), ou dès le survol d'une souris (« moderate »), le navigateur prépare la page
// suivante en entier. « prefetch » ne suffit pas : Cloudflare le refuse (503). Sur un écran tactile, « moderate »
// préparerait des pages au simple arrêt du défilement, que personne n'a choisies.
const MARK_HOVER = "matchMedia('(hover: hover) and (pointer: fine)').matches&&document.documentElement.classList.add('can-hover');";
function renderNextPageHead(lang, indent = '    ') {
  const where = [{ href_matches: nextPagePatterns(lang) }, { not: { selector_matches: SKIPPED_LINKS } }];
  const rules = {
    prerender: [
      { where: { and: where }, eagerness: 'conservative' },
      { where: { and: [...where, { selector_matches: '.can-hover a' }] }, eagerness: 'moderate' },
    ],
  };
  return [
    `${indent}<script type="speculationrules">${JSON.stringify(rules)}</script>`,
    `${indent}<script>${MARK_HOVER}${HOLD_UNTIL_OPENED}</script>`,
  ].join('\n');
}

module.exports = { nextPagePatterns, renderNextPageHead };
