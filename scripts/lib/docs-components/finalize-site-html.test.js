const { keepColonsWithWords } = require('./finalize-site-html');

describe('shared page typography', () => {
  it('keeps French colons with the preceding word, including inline links and line breaks', () => {
    const page = '<html lang="fr"><body><a>Un rêve : le noter</a><p><strong>Journal</strong> \n: au réveil</p><p>Tarif :</p></body></html>';
    const result = keepColonsWithWords(page);
    expect(result).toContain('<a>Un rêve\u00a0: le noter</a>');
    expect(result).toContain('<strong>Journal</strong>\u00a0: au réveil');
    expect(result).toContain('<p>Tarif\u00a0:</p>');
    expect(keepColonsWithWords(result)).toBe(result);
  });

  it('handles a citation with no space after the sign', () => {
    expect(keepColonsWithWords('<html lang="fr"><a>Source :Étude</a></html>')).toContain('Source\u00a0: Étude');
  });

  it.each(['en', 'de', 'es', 'it', 'pt-BR'])('uses adjacent colons in %s and respects inline languages', lang => {
    const result = keepColonsWithWords('<html lang="' + lang + '"><p>Plus : 10</p><span lang="fr-FR">Prix : local</span></html>');
    expect(result).toContain('<p>Plus: 10</p>');
    expect(result).toContain('Prix\u00a0: local');
  });

  it('preserves markup, code, links, times, existing entities and structured data byte for byte', () => {
    const page = '<html lang="fr"><head><meta content="A : B"><style>p :is(a) { color: red }</style></head>' +
      '<body><script type="application/ld+json">{"value" : "A : B"}</script><script>a ? b : c</script>' +
      '<!-- text : note --><div title="Label : title">À 06:43 &amp; 08:15&nbsp;: https://noctalia.app/</div>' +
      '<a href="mailto:contact@noctalia.app">Mot\u202f: suite</a><code>x : y</code>' +
      '<pre>key : value</pre><textarea>récit : mer</textarea><svg><text>A : B</text></svg></body></html>';
    expect(keepColonsWithWords(page)).toBe(page);
  });
});
