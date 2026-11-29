import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Metro serves shared/auth/auth.web.ts on the web and shared/auth/auth.ts elsewhere, while TypeScript only
// resolves shared/auth/auth.ts: an export added to one file alone type-checks and then fails at
// startup on the other platform. No journey can catch that before the app is built.
const exportsOf = (file: string) =>
  new Set([...readFileSync(join(__dirname, '..', file), 'utf8').matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map((match) => match[1]));

describe('shared/auth/auth platform files', () => {
  it('export the same functions, apart from the native-only link helpers', () => {
    const native = exportsOf('auth.ts');
    const web = exportsOf('auth.web.ts');
    const nativeOnly = new Set(['getNativeEmailRedirect', 'getWebRecoveryLinkState']);

    expect([...native].filter((name) => !web.has(name) && !nativeOnly.has(name))).toEqual([]);
    expect([...web].filter((name) => !native.has(name))).toEqual([]);
  });
});
