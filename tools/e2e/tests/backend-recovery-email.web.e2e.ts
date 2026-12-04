import { randomUUID } from 'node:crypto';
import { describe, expect } from 'e2e';
import type { Browser } from '@e2e-dev/web';
import type { Page } from 'playwright/test';
import { backendMail, client, test } from '../backend-fixtures';

async function openRecoveryLink(
  browser: Browser, page: Page, link: string, appOrigin: string, expected: 'fresh' | 'spent',
) {
  const entry = '/__e2e_recovery_mail';
  const route = new URL(entry, appOrigin).href;
  // Follow the actual Auth link without exposing the verification URL to the
  // browser log. Chromium still handles the returned callback and its PKCE state.
  const response = await fetch(link, { redirect: 'manual', signal: AbortSignal.timeout(5000) })
    .catch(() => { throw new Error('The local Auth recovery link could not be opened'); });
  const callback = URL.parse(response.headers.get('location') ?? '');
  if (response.status < 300 || response.status >= 400 || callback?.origin !== appOrigin ||
    callback.pathname !== '/auth/reset-password' || callback.username || callback.password) {
    throw new Error('The local Auth verification did not redirect to this app');
  }
  // Assert the server verdict before Chromium can reject a code because its PKCE
  // verifier was already consumed. Keep authorization codes out of assertion output.
  const fragment = new URLSearchParams(callback.hash.slice(1));
  const errorCode = callback.searchParams.get('error_code') ?? fragment.get('error_code');
  const credentialKeys = [
    'code', 'token', 'token_hash', 'access_token', 'refresh_token', 'provider_token', 'provider_refresh_token',
  ];
  const hasCredential = [callback.searchParams, fragment].some(params =>
    credentialKeys.some(key => params.has(key)) ||
    params.getAll('sb_flow_id').some(flow => flow.includes('?token_hash=')));
  if (expected === 'fresh' && (!callback.searchParams.get('code') || errorCode !== null)) {
    throw new Error('Local Auth did not issue a code for the fresh recovery link');
  }
  if (expected === 'spent' && (errorCode !== 'otp_expired' || hasCredential)) {
    throw new Error('Local Auth did not reject the spent recovery link');
  }

  // The SDK owns the navigation to the neutral URL and suppresses intermediate URLs.
  await page.route(route, handler => handler.fulfill({
    status: 302,
    headers: { location: callback.href, 'cache-control': 'no-store' },
  }));
  try {
    await browser.goto(entry, { waitUntil: 'networkidle', timeout: 20_000 });
    await page.waitForFunction(() =>
      location.pathname === '/auth/reset-password' &&
      !/[?#&](?:code|token|token_hash|access_token|refresh_token)=/i.test(location.search + location.hash),
    undefined, { timeout: 15_000 });
  } catch {
    await page.goto('about:blank', { timeout: 2_000 }).catch(() => undefined);
    throw new Error('The local recovery link did not reach the password reset screen');
  } finally {
    await page.unroute(route);
  }
}

describe('Password recovery through local email', { tags: ['auth-mail'] }, () => {
  test('the recovery email changes the password once for its owner', {
    skip: backendMail ? false : 'Start the owned mailbox with npm run test:e2e:backend -- --mail --tag auth-mail',
    timeout: 180_000,
  }, async ({ accounts, backend, browser, page, screen }) => {
    const account = accounts.free;
    const newPassword = `E2e!${randomUUID()}`;
    const appOrigin = new URL(page.url()).origin;
    await screen.getByTestId('btn.onboarding.intro.next').tap();
    await screen.getByTestId('btn.onboarding.skip').tap();
    await expect(screen.getByTestId('screen.recording', { visible: true })).toBeVisible();
    await screen.getByTestId('btn.recording.home', { visible: true })
      .or(screen.getByTestId('tab.home', { visible: true })).tap();
    await screen.getByTestId('btn.header.home.settings').tap();
    await screen.getByTestId('quick-settings.signin').tap();
    await screen.getByTestId('btn.auth.forgotPassword').tap();
    await screen.getByTestId('input.auth.forgotPasswordEmail').fill(account.email);
    await screen.getByTestId('btn.auth.sendPasswordReset').tap();
    await expect(screen.getByTestId('text.auth.forgotPasswordStatus')).toBeVisible();

    // The service polls its own Mailpit for this fresh account's one recovery link.
    const link = await backend.recoveryLink(account.email, appOrigin);
    await openRecoveryLink(browser, page, link, appOrigin, 'fresh');
    const reset = screen.getByTestId('screen.auth.resetPassword');
    await reset.getByTestId('input.auth.recoveryEmail').fill(account.email);
    await page.getByTestId('input.auth.newPassword').fill(newPassword);
    await page.getByTestId('input.auth.confirmPassword').fill(newPassword);
    await reset.getByTestId('btn.auth.updatePassword').tap();
    await expect(reset.getByTestId('btn.auth.resetContinue')).toBeVisible();

    const verifier = client();
    try {
      const { data: oldSession, error: oldError } = await verifier.auth.signInWithPassword(account);
      expect(oldError?.code).toBe('invalid_credentials');
      expect(oldSession.session).toBeNull();
      const { data: newSession, error: newError } = await verifier.auth.signInWithPassword({
        email: account.email, password: newPassword,
      });
      expect(newError).toBeNull();
      expect(newSession.user?.id).toBe(account.id);
    } finally {
      await verifier.auth.signOut({ scope: 'local' });
    }
    await openRecoveryLink(browser, page, link, appOrigin, 'spent');
    await expect(reset).toContainText('This link is no longer valid');
    await expect(reset.getByTestId('input.auth.newPassword')).toHaveCount(0);
  });
});
