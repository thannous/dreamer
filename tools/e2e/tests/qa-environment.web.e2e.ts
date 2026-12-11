import type { Request } from 'playwright/test';
import { test, expect, login } from '../backend-fixtures';

test.describe('QA environment', () => {
  test('restores the authenticated session after a Mock round trip', async ({ accounts, app, backend, page }) => {
    const account = accounts.free;
    await login(page, account);
    const mock = page.getByTestId('qa.environment.mock');
    const real = page.getByTestId('qa.environment.real');
    const status = page.getByTestId('qa.environment.status');
    const liveStatus = status.filter({ hasText: 'Configured account and live services.' });
    const mockStatus = status.filter({ hasText: 'Test account and simulated responses.' });
    const email = page.getByTestId('text.auth.email');
    await liveStatus.waitFor();

    const requestsInMock: string[] = [];
    let observeMock = false;
    const observe = (request: Request) => {
      const url = new URL(request.url());
      if (observeMock && url.origin === backend.origin) requestsInMock.push(url.pathname);
    };
    page.on('request', observe);
    try {
      await Promise.all([page.waitForEvent('load'), mock.click()]);
      observeMock = true;
      await page.goto('/settings?section=account', { waitUntil: 'domcontentloaded' });
      await mockStatus.waitFor();
      const emailInMock = await email.count();
      await app.screenshot('qa-mode-mock');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await mockStatus.waitFor();
      observeMock = false;
      await Promise.all([page.waitForEvent('load'), real.click()]);
      await page.goto('/settings?section=account', { waitUntil: 'domcontentloaded' });

      await expect(liveStatus).toBeVisible();
      await expect(email).toContainText(account.email);
      expect(emailInMock).toBe(0);
      expect(requestsInMock).toEqual([]);
    } finally {
      page.off('request', observe);
    }
  });
});
