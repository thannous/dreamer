import type { Screen } from 'e2e';
import { expect } from 'e2e';
import { journeyTest } from '../traced-parity-test';
import { answerSeal, journal, openSettings, selectProfile } from '../web-journeys';

const test = journeyTest({ tags: ['zone-paiement', 'plus-analysis'] });
const story = 'A silver ferry carried my bicycle and a yellow kite to a quiet island.';

async function saveAndOpenOffer(screen: Screen) {
  await screen.getByTestId('input.dreamTranscript').fill(story);
  await screen.getByTestId('btn.saveDream').tap();
  await expect(screen.getByTestId('component.transcriptCard')).toContainText(story);
  await screen.getByTestId('btn.dream.primaryCta').tap();
  await expect(screen.getByTestId('screen.paywall')).toBeVisible();
  await expect(screen.getByTestId('text.paywall.dreamExcerpt')).toContainText('A silver ferry');
  await expect(screen.getByTestId('btn.paywall.purchase')).toHaveText('Subscribe and analyze this dream');
}

async function expectReading(screen: Screen) {
  await expect(screen.getByTestId('screen.paywall')).toHaveCount(0, { timeout: 20_000 });
  await expect(screen.getByTestId('component.dreamDetail.readingZone')).toContainText(/\S[\s\S]{80}/);
  await expect(screen.getByTestId('component.transcriptCard')).toContainText(story);
  await expect(screen.getByTestId('component.analysisPreview')).toHaveCount(0);
  await expect(screen.getByText('You have used your 3 included interpretations', { exact: false })).toHaveCount(0);
}

test('an exhausted account buys annual Plus from its saved dream and receives that reading', async ({ screen, browser }) => {
  await selectProfile(screen, browser, 'existing');
  await saveAndOpenOffer(screen);
  await screen.getByTestId('btn.paywall.selectAnnual').tap();

  await screen.getByTestId('btn.paywall.purchase').tap();

  await expectReading(screen);
  await expectOperationCounts(screen, 'purchase');
});

async function expectOperationCounts(screen: Screen, action: 'purchase' | 'restore' | 'none') {
  await journal(screen);
  await openSettings(screen);
  await expect(screen.getByTestId('quota.analysisValue')).toContainText('Unlimited');
  if (!await screen.getByTestId('text.subscription.qa.mode').isVisible()) {
    await screen.getByTestId('screen.subscription.qaLab.toggle').tap();
  }
  await expect(screen.getByTestId('text.subscription.qa.purchaseCalls')).toHaveText(action === 'purchase' ? '1' : '0');
  await expect(screen.getByTestId('text.subscription.qa.restoreCalls')).toHaveText(action === 'restore' ? '1' : '0');
}

async function prepareBilling(screen: Screen, scenario: 'purchase' | 'restore' | 'cancel') {
  await openSettings(screen);
  await screen.getByTestId('screen.subscription.qaLab.toggle').tap();
  await expect(screen.getByTestId('text.subscription.qa.mode')).toContainText('Mock services');
  await expect(screen.getByTestId('quota.analysisValue')).toHaveText('3 / 3');
  if (scenario === 'restore') await screen.getByTestId('btn.subscription.qa.scenario.restore_available').tap();
  if (scenario === 'cancel') await screen.getByTestId('btn.subscription.qa.purchase.cancelled').tap();
  else await screen.getByTestId('btn.subscription.qa.delayActivation').tap();
  await screen.getByTestId('settings.back').tap();
  await screen.getByTestId('tab.addDream', { visible: true }).tap();
}

for (const action of ['purchase', 'restore'] as const) {
  test(`a delayed Plus ${action} automatically resumes the right dream without a second payment`, async ({ screen, browser }) => {
    await selectProfile(screen, browser, 'existing');
    await prepareBilling(screen, action);
    await saveAndOpenOffer(screen);
    if (action === 'purchase') await screen.getByTestId('btn.paywall.selectMonthly').tap();

    await screen.getByTestId(`btn.paywall.${action}`).tap();
    await expect(screen.getByTestId('screen.paywall')).toContainText('Access activation is still pending');
    await expect(screen.getByTestId('component.dreamDetail.readingZone')).toHaveCount(0);

    await expectReading(screen);
    await expectOperationCounts(screen, action);
  });
}

test('cancelling the Plus offer leaves the fourth dream saved and unanalyzed', async ({ screen, browser }) => {
  await selectProfile(screen, browser, 'existing');
  await prepareBilling(screen, 'cancel');
  await saveAndOpenOffer(screen);

  await screen.getByTestId('btn.paywall.purchase').tap();
  await expect(screen.getByTestId('btn.paywall.purchase')).toBeEnabled();
  await screen.getByTestId('btn.paywall.close').tap();

  await expect(screen.getByTestId('component.transcriptCard')).toContainText(story);
  await expect(screen.getByTestId('component.dreamDetail.readingZone')).toHaveCount(0);
  await expect(screen.getByTestId('btn.dream.primaryCta')).toContainText(/with Plus/i);
  await journal(screen);
  await openSettings(screen);
  await expect(screen.getByTestId('quota.analysisValue')).toHaveText('3 / 3');
});

test('a paying subscriber with renewal turned off can analyze past the free quota without another sale', async ({ screen, browser }) => {
  await selectProfile(screen, browser, 'existing');
  await openSettings(screen);
  await screen.getByTestId('screen.subscription.qaLab.toggle').tap();
  await expect(screen.getByTestId('text.subscription.qa.mode')).toContainText('Mock services');
  await expect(screen.getByTestId('quota.analysisValue')).toHaveText('3 / 3');
  await screen.getByTestId('btn.subscription.qa.scenario.cancelled').tap();
  await screen.getByTestId('btn.subscription.qa.refresh').tap();
  await expect(screen.getByTestId('quota.analysisValue')).toContainText('Unlimited');
  await screen.getByTestId('settings.back').tap();
  await screen.getByTestId('tab.addDream', { visible: true }).tap();

  await screen.getByTestId('input.dreamTranscript').fill(story);
  await screen.getByTestId('btn.saveDream').tap();
  await answerSeal(screen, 'now');

  await expectReading(screen);
  await expectOperationCounts(screen, 'none');
});
