const fs = require('node:fs');
const path = require('node:path');
const routes = fs.readFileSync(path.join(__dirname, '../../docs-src/static/_redirects'), 'utf8')
  .split(/\r?\n/).map(line => line.trim().split(/\s+/));

it.each(['terms', 'privacy-policy'])('redirects only the legacy ca %s to its English equivalent', slug => {
  for (const source of [`/ca/${slug}`, `/ca/${slug}/`]) {
    expect(routes.filter(([src]) => src === source)).toEqual([[source, `/en/${slug}`, '301']]);
  }
  expect(routes.some(([src]) => src === '/ca/*')).toBe(false);
});
