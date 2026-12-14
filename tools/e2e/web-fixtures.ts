import type { Browser } from '@e2e-dev/web';
import type { App } from 'e2e';
import { appMediaResponse } from './app-media-fixtures.ts';
import { webLocale } from './web-engine.ts';

// The last sentence names Google. Details cover the other AI uses.
const aiConsentDisclosures: Record<string, string> = {
  'fr-FR': 'Noctalia peut envoyer ton récit aux modèles Gemini de Google pour illustrer et comprendre ton rêve.',
  'de-DE': 'Noctalia kann deinen Traumtext an die Gemini-Modelle von Google senden, um deinen Traum zu illustrieren und zu verstehen.',
  'en-US': 'Noctalia may send your story to Google’s Gemini models to illustrate and understand your dream.',
};
export const aiConsentDisclosure = aiConsentDisclosures[webLocale] ?? aiConsentDisclosures['en-US'];

const PICSUM_HOST = /^(picsum\.photos|fastly\.picsum\.photos)$/;
const PICSUM_SVG = { contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#eee"/></svg>' };
const SERVICE_HOST = /revenuecat|supabase|stripe|purchases|billing/i;

/**
 * Same-origin requests continue; app media and picsum are answered locally; everything else is
 * aborted. Returns the billing/backend hosts it aborted, for a fixture to assert on after the body.
 * Routes a test registers later still win.
 */
export async function guardNetwork(browser: Browser, app: App): Promise<string[]> {
  const origin = new URL(app.baseUrl!).origin;
  const serviceRequests: string[] = [];
  await browser.route('**/*', async route => {
    const url = new URL(route.request.url);
    const media = appMediaResponse(url);
    if (url.origin === origin) await route.continue();
    else if (media) await route.fulfill(media);
    else if (PICSUM_HOST.test(url.hostname)) await route.fulfill(PICSUM_SVG);
    else {
      if (SERVICE_HOST.test(url.hostname)) serviceRequests.push(url.hostname);
      await route.abort();
    }
  });
  return serviceRequests;
}

export async function isolateWeb(browser: Browser, app: App) {
  await guardNetwork(browser, app);
}
