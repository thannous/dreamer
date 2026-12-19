// Stable catalogue IDs keep the same painting across translations. A missed
// symbol returns null so the site's coverage test can catch new additions.
const groups = {
  ocean: 'ocean fish shark whale dolphin jellyfish octopus turtle island beach boat swimming',
  water: `
    water flood rain river lake waterfall tsunami ice waves frog crocodile
    bridge bathroom toilet swimming-pool lighthouse mirror broken-glass
    crying drowning abandonment breakup cheating ex-partner urinating cleaning`,
  forest: `
    forest tree fog snake dog cat spider lion wolf horse cow rabbit mouse rat
    bear elephant ant worms cockroach lice scorpion wasp tiger deer pig monkey
    lizard fox fly house path road cave tunnel door key shoes bicycle running
    lost hiding searching eating witch neighbor meat insects fruit bull`,
  sky: `
    mountain wind bird owl eagle crow bat cliff airport tower window plane
    flying climbing moving-house rainbow angel sky clouds travel`,
  ember: `
    fire lightning volcano dragon kitchen desert city street car train
    gold candle driving stage sun light party fireworks alcohol dancing smoking`,
  petals: `
    rose flowers snow butterfly bee unicorn pregnancy hair heart garden
    ring gift doll clothes wedding birth kissing baby child mother father
    sibling partner friend grandmother grandfather crush twins christmas family
    cake jewelry eggs wedding-dress`,
  book: `
    school classroom workplace hotel mall castle train-station library maze
    money phone bus suitcase passport watch book letter wallet clock bag
    exam late missing-train teacher coworker boss royalty celebrity stars outer-space
    lottery`,
  // Keep the most difficult scenes quiet. Only a distant star crosses the sky.
  night: `
    storm apocalypse earthquake tornado teeth nudity blood mouth eyes hands
    feet illness excrement vomiting nails stairs hospital elevator bedroom
    basement attic prison cemetery church wall hallway pregnancy-test mask
    gun knife coffin falling death chase accident arguing funeral surgery
    bleeding trapped unable-to-speak paralysis screaming sex attack killing
    fighting kidnapping war explosion deceased-person stranger police doctor
    shadow ghost demon monster zombie alien clown burglar crowd moon night god period`,
};

const symbols = new Map(Object.entries(groups).flatMap(([motif, names]) =>
  names.trim().split(/\s+/).map(name => ['symbol.' + name, motif])
));

function motifFor(id) {
  if (id.startsWith('symbol.')) return symbols.get(id) ?? null;
  if (id === 'page.home') return 'ocean';
  if (/nightmare|scary|death|paralysis|anxiety|stress|chased|teeth/.test(id)) return 'night';
  if (/water|emotion|recurring|about-ex/.test(id)) return 'water';
  if (/animal|snake|nature|environment|locations|places/.test(id)) return 'forest';
  if (/flying|lucid|vacation|creativity|actions/.test(id)) return 'sky';
  if (/heatwave|daylight|positive|wakefulness/.test(id)) return 'ember';
  if (/people|children|spring|pregnancy/.test(id)) return 'petals';
  if (/index|journal|dictionary|guide|history|school|exam|objects|science|study|remember|forget|methodology|press|faq/.test(id)) return 'book';
  return 'night';
}

module.exports = { motifFor };
