/**
 * The decision model's verdict on the parcours the zones leave out, through
 * the TesterArmy Filters API (`@e2e-dev/decision`, OpenAI's Decisions API).
 * run.mjs calls the filters twice, `e2e list` then `e2e run`, and
 * checks that the run selected exactly what the list did, so the first answer
 * for a commit and a test set is kept in the clone's git directory and reused.
 * A rerun of verify:pr on the same commit asks nothing either. A failure is
 * kept for a few minutes only: long enough for the run to fall back to the
 * zones as its list did, short enough for a later verify:pr to ask again.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DECISION_MODEL, sentToDecisionModel, unzonedFiles } from './zones.mjs';

/** @param {{ model: string, base: string, head: string, files: readonly string[], tests: readonly string[] }} input */
export function verdictKey({ model, base, head, files, tests }) {
  // `longDiff` names the rule of judge(): an answer kept under an older rule is another question.
  return createHash('sha256').update(JSON.stringify({ model, longDiff: 'unzoned', base, head, files: [...files].sort(), tests: [...tests].sort() })).digest('hex');
}

function gitRead(git, root, args) {
  return git('git', args, { cwd: root, encoding: 'utf8' }).trim();
}

/** How long a failed answer stands for the same question. */
export const FAILURE_TTL_MS = 10 * 60_000;

function readVerdict(file, now) {
  try {
    const kept = JSON.parse(readFileSync(file, 'utf8'));
    if (kept && typeof kept.failed === 'string' && Number.isFinite(kept.at))
      return now - kept.at < FAILURE_TTL_MS ? kept : null;
    if (kept && typeof kept.exclude === 'object' && kept.exclude !== null && !Array.isArray(kept.exclude)
      && Object.values(kept.exclude).every(reason => typeof reason === 'string'))
      return { ...kept, relevance: scores(kept.relevance) };
  } catch {}
  return null;
}

/** The model's scores (decision 0.3.3), kept only when each is a number from 0 to 1. */
function scores(relevance) {
  if (!relevance || typeof relevance !== 'object' || Array.isArray(relevance)) return undefined;
  const entries = Object.entries(relevance).filter(([, score]) => Number.isFinite(score) && score >= 0 && score <= 1);
  return entries.length ? Object.fromEntries(entries) : undefined;
}

function keep(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.${process.pid}`, JSON.stringify(value));
  renameSync(`${file}.${process.pid}`, file);
}

/**
 * What the filter notes for a diff too long to send: it judged no journey and
 * keeps them all. Its wording is pinned on the installed package by
 * decision-verdict.test.mjs.
 */
const DIFF_TOO_LONG = /the diff is over \d+ kB, so the decision filter left nothing out/;

/**
 * The model's answer. When the whole change is too long to send, the zones
 * already chose the journeys of the files they name, so the model reads only
 * the files no zone names. With none, the zones decide alone. If even those
 * are too long, every journey stays. Until December 2026 any long diff replayed
 * the whole app, 212 journeys for the 95 of its zones.
 */
async function judge(decision, asked, context, files) {
  const about = part => decision.filter(asked, { ...context, changes: { ...context.changes, files: part } });
  const verdict = await about(files);
  if (!DIFF_TOO_LONG.test(verdict.note ?? '')) return verdict;
  const unzoned = unzonedFiles(files);
  if (unzoned.length === 0) {
    return { exclude: Object.fromEntries(asked.map(test => [test.id, 'diff trop long, aucun fichier hors zone'])),
      note: 'diff trop long pour le modele, zones seules' };
  }
  const rest = await about(unzoned);
  const why = DIFF_TOO_LONG.test(rest.note ?? '')
    ? `diff trop long, comme ses ${unzoned.length} fichiers hors zone : tout est rejoue`
    : ['diff trop long', `fichiers hors zone lus par le modele : ${unzoned.length}`, rest.note].filter(Boolean).join(', ');
  return { ...rest, note: why };
}

async function loadDecisionFilter() {
  const [{ decisionFilter }, { openai }] = await Promise.all([import('@e2e-dev/decision'), import('@ai-sdk/openai')]);
  // Reads OPENAI_API_KEY. The diff (no internal docs, no Markdown) and the journey files go to OpenAI's API.
  return decisionFilter({ model: openai.decisionModel(DECISION_MODEL) });
}

/**
 * Asks the decision filter about `asked`, or reuses its answer for the same
 * commit, base, changed files and tests. The model sees the change without
 * internal docs and Markdown; a change of only those asks nothing and leaves
 * out every asked parcours, as the zones did. A diff too long to send is asked
 * about the files no zone names (judge). Throws when the model cannot answer
 * at all (no route, every call failed, past the caller's deadline); the caller
 * then keeps the zones alone. An interrupted run keeps no failure.
 * @param {readonly import('e2e').TestFilterCandidate[]} asked
 * @param {import('e2e').TestFilterContext} context
 */
export async function decisionVerdict(asked, context, { load = loadDecisionFilter, git = execFileSync, now = Date.now } = {}) {
  const files = context.changes.files.filter(sentToDecisionModel);
  // e2e promises a non-empty list; an empty one makes the filter keep every parcours.
  if (files.length === 0)
    return { exclude: Object.fromEntries(asked.map(test => [test.id, 'documentation seule'])), note: 'documentation seule, modele non consulte' };
  const root = context.changes.root;
  const key = verdictKey({
    model: DECISION_MODEL, base: context.changes.base, head: gitRead(git, root, ['rev-parse', 'HEAD']),
    files, tests: asked.map(test => test.id),
  });
  const file = join(gitRead(git, root, ['rev-parse', '--path-format=absolute', '--git-common-dir']), 'verify-cache', 'e2e-decision', `${key}.json`);
  const cached = readVerdict(file, now());
  if (cached?.failed !== undefined) throw new Error(`${cached.failed} (echec repris)`);
  if (cached) return { exclude: cached.exclude, ...(cached.relevance ? { relevance: cached.relevance } : {}),
    note: ['verdict repris', cached.note].filter(Boolean).join(', ') };
  let verdict;
  try {
    verdict = await judge(await load(), asked, context, files);
  } catch (error) {
    const interrupted = context.signal.aborted && context.signal.reason?.name !== 'TimeoutError';
    if (!interrupted) keep(file, { failed: (error instanceof Error ? error.message : String(error)).split('\n')[0], at: now() });
    throw error;
  }
  const relevance = scores(verdict.relevance);
  const kept = { exclude: { ...verdict.exclude }, ...(relevance ? { relevance } : {}), ...(verdict.note ? { note: verdict.note } : {}) };
  keep(file, kept);
  return kept;
}
