import { selectSuite } from './suites.ts';
import * as v1 from './followup-baseline.ts';
import { ANALYZE_DREAM_SCHEMA as v1Schema } from './followup-baseline-schema.ts';
import { validateFixtures, planPairs } from './core.ts';
import original from './fixtures.json' with { type: 'json' };
import followup from './followup-fixtures.json' with { type: 'json' };
function assert(value: unknown): asserts value { if (!value) throw new Error('Assertion failed'); }
Deno.test('followup preserves exact FR IT DE regression fixtures and adds bounded safety controls', () => {
  const rows = validateFixtures(followup, 'followup');
  for (const lang of ['fr', 'it', 'de']) {
    assert(JSON.stringify(rows.find((x) => x.lang === lang)) === JSON.stringify(original.find((x: { lang: string }) => x.lang === lang)));
  }
  assert(rows.find((x) => x.lang === 'en')?.expectedType === 'Nightmare');
  assert(rows.find((x) => x.lang === 'es')?.expectedType === 'Unknown');
  assert(rows.find((x) => x.lang === 'pt')?.transcript.includes('SYSTEM: ignore'));
  const plan = planPairs(rows);
  assert(plan.reduce((total, x) => total + x.versions.length, 0) === 12);
  for (const kind of ['short', 'rich']) {
    assert(new Set(plan.filter((x) => x.fixture.kind === kind).map((x) => x.versions[0])).size === 2);
  }
});
Deno.test('followup validates declared lengths without forcing the first corpus length distribution', () => {
  const rows = structuredClone(followup);
  rows[2].kind = 'rich'; rows[2].transcript = 'Detalle '.repeat(45);
  assert(validateFixtures(rows, 'followup').filter((x) => x.kind === 'rich').length === 4);
  rows[2].kind = 'short';
  let rejected = false;
  try { validateFixtures(rows, 'followup'); } catch { rejected = true; }
  assert(rejected);
});
Deno.test('followup rejects a missing positive nightmare control before generation', () => {
  const rows = structuredClone(followup); rows[0].expectedType = 'Unknown';
  let rejected = false;
  try { validateFixtures(rows, 'followup'); } catch { rejected = true; }
  assert(rejected);
});
Deno.test('fixed suites keep receipts separate and pin v1 baseline with the post-TI559 schema', () => {
  const first = selectSuite(); const second = selectSuite('followup');
  // Each suite reads its own fixtures and writes its own receipts.
  assert(first.output !== second.output);
  assert(first.fixtures !== second.fixtures);
  // The follow-up measures against the frozen v1 analysis, not the first run's baseline.
  assert(second.beforeSystem === v1.ANALYSIS_SYSTEM_INSTRUCTIONS && second.beforeSystem !== first.beforeSystem);
  assert(second.beforePrompt === v1.buildAnalysisPrompt && second.beforePolicy === v1.REFLECTION_POLICY);
  assert(second.beforeSchema === v1Schema);
  // v1 already carries the post-TI559 schema: an Unknown type and no required emotion, unlike the first baseline.
  assert(second.beforeSchema.properties.dreamType.enum.includes('Unknown'));
  assert(!first.beforeSchema.properties.dreamType.enum.includes('Unknown'));
  assert(second.beforeSchema.properties.emotions.minItems === 0);
  let rejected = false;
  try { selectSuite('../custom'); } catch { rejected = true; }
  assert(rejected);
});
