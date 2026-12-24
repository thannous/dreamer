// Index du blog, des guides et dictionnaire : l'image d'en-tête passe avant les vignettes. Sur une connexion lente,
// Chrome demande aussi les images différées loin sous l'écran, et elles partagent la ligne avec elle. Tant que l'image
// d'en-tête (fetchpriority="high") n'est pas arrivée, les vignettes n'ont pas de boîte, donc pas de requête. Elles
// reviennent à son arrivée, à son échec, au premier défilement (page ou carrousel), au premier appui ou à la première touche. Leurs cadres gardent leur taille :
// rien ne bouge. Sans script, la page est inchangée. Un cadre qui prendrait sa taille de l'image ne convient pas ici.
const STYLE = '.hero-first main img[loading="lazy"]{display:none!important}';
const SCRIPT = '(function(d,c){' +
  "c.add('hero-first');" +
  "function show(){c.remove('hero-first')}" +
  "['load','error'].forEach(function(type){d.addEventListener(type,function(e){" +
  "if(e.target.getAttribute&&e.target.getAttribute('fetchpriority')==='high')show()},true)});" +
  "['load','scroll','pointerdown','keydown'].forEach(function(type){addEventListener(type,show,{once:true,passive:true,capture:true})})" +
  '}(document,document.documentElement.classList))';

function renderHeroFirstHead(indent = '    ') {
  return `${indent}<style>${STYLE}</style>\n${indent}<script>${SCRIPT}</script>`;
}

module.exports = { renderHeroFirstHead };
