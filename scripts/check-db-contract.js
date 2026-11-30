'use strict';
/* global __dirname */

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { Client } = require('pg');

const DEFAULT_MANIFEST_PATH = path.resolve(__dirname, '..', 'supabase', 'db-contract.manifest.json');
const REPO_ROOT = path.resolve(__dirname, '..');
// The local stack has no fixed port (`[experimental] stack = true`): --local asks the pinned CLI.
const LOCAL_STATUS_COMMAND = 'supabase status --env --output-format json';

function parseArgs(argv) {
  const options = {
    manifestPath: DEFAULT_MANIFEST_PATH,
    local: false,
    json: false,
    dbUrl: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--local') {
      options.local = true;
      continue;
    }

    if (arg === '--json') {
      options.json = true;
      continue;
    }

    if (arg === '--manifest') {
      options.manifestPath = path.resolve(process.cwd(), argv[i + 1] ?? '');
      i += 1;
      continue;
    }

    if (arg === '--db-url') {
      options.dbUrl = argv[i + 1] ?? null;
      i += 1;
      continue;
    }

    if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  return options;
}

function printHelp() {
  console.log(`
Usage:
  node ./scripts/check-db-contract.js [--local] [--db-url <postgres-url>] [--manifest <path>] [--json]

Connection resolution:
  1. --db-url
  2. SUPABASE_DB_URL
  3. DATABASE_URL
  4. --local -> SUPABASE_LOCAL_DB_URL, else DB_URL from \`${LOCAL_STATUS_COMMAND}\` (running local stack)

Examples:
  npm run db:contract:check -- --local
  SUPABASE_DB_URL=postgresql://... npm run db:contract:check
  npm run db:contract:check -- --db-url <DB_URL printed by supabase status --env>
`.trim());
}

function parseStatusEnv(text) {
  const raw = String(text ?? '').trim();
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed?.DB_URL === 'string' && parsed.DB_URL ? parsed.DB_URL : null;
  } catch {
    // Older or text output: DB_URL='...' (or double-quoted, or bare) on its own line.
    const match = /^DB_URL=(?:'([^'\n]*)'|"([^"\n]*)"|(\S+))\s*$/m.exec(raw);
    return match ? match[1] ?? match[2] ?? match[3] : null;
  }
}

function readLocalStackDbUrl(env = process.env, spawn = spawnSync) {
  const cli = path.join(REPO_ROOT, 'node_modules/.bin/supabase');
  const result = spawn(cli, ['status', '--env', '--output-format', 'json'], {
    cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000,
    env: { ...env, SUPABASE_EXPERIMENTAL_STACK: '1' },
  });
  const dbUrl = result.status === 0 ? parseStatusEnv(result.stdout) : null;
  if (!dbUrl) {
    // Never guess a port: a stale default could reach another project's database.
    throw new Error(`--local needs a running local stack (\`${LOCAL_STATUS_COMMAND}\` gave no DB_URL) or SUPABASE_LOCAL_DB_URL`);
  }
  return dbUrl;
}

function resolveDbUrl(options, env, readLocal = readLocalStackDbUrl) {
  if (options.dbUrl) return options.dbUrl;
  if (env.SUPABASE_DB_URL) return env.SUPABASE_DB_URL;
  if (env.DATABASE_URL) return env.DATABASE_URL;
  if (options.local) return env.SUPABASE_LOCAL_DB_URL || readLocal(env);
  return null;
}

function loadManifest(manifestPath) {
  const raw = fs.readFileSync(manifestPath, 'utf8');
  return JSON.parse(raw);
}

async function fetchTableColumns(client, tables) {
  const schemas = [...new Set(tables.map((table) => table.schema))];
  const names = [...new Set(tables.map((table) => table.name))];

  const { rows } = await client.query(
    `
      select table_schema, table_name, column_name
      from information_schema.columns
      where table_schema = any($1::text[])
        and table_name = any($2::text[])
      order by table_schema, table_name, ordinal_position
    `,
    [schemas, names]
  );

  const result = new Map();
  rows.forEach((row) => {
    const key = `${row.table_schema}.${row.table_name}`;
    const existing = result.get(key) ?? new Set();
    existing.add(row.column_name);
    result.set(key, existing);
  });
  return result;
}

async function fetchFunctions(client, requiredFunctions) {
  const schemas = [...new Set(requiredFunctions.map((fn) => fn.schema))];
  const names = [...new Set(requiredFunctions.map((fn) => fn.name))];

  const { rows } = await client.query(
    `
      select
        n.nspname as schema_name,
        p.proname as function_name,
        pg_get_function_identity_arguments(p.oid) as identity_arguments,
        pg_get_function_result(p.oid) as function_result
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = any($1::text[])
        and p.proname = any($2::text[])
    `,
    [schemas, names]
  );

  const result = new Map();
  rows.forEach((row) => {
    const key = `${row.schema_name}.${row.function_name}(${row.identity_arguments ?? ''})`;
    result.set(key, {
      schema: row.schema_name,
      name: row.function_name,
      identityArguments: row.identity_arguments ?? '',
      result: row.function_result,
    });
  });
  return result;
}

async function fetchTriggers(client, requiredTriggers) {
  const schemas = [...new Set(requiredTriggers.map((trigger) => trigger.schema))];
  const tableNames = [...new Set(requiredTriggers.map((trigger) => trigger.table))];

  const { rows } = await client.query(
    `
      select
        table_ns.nspname as table_schema,
        table_rel.relname as table_name,
        trigger_obj.tgname as trigger_name,
        function_ns.nspname as function_schema,
        function_obj.proname as function_name,
        pg_get_triggerdef(trigger_obj.oid, true) as trigger_definition
      from pg_trigger trigger_obj
      join pg_class table_rel on table_rel.oid = trigger_obj.tgrelid
      join pg_namespace table_ns on table_ns.oid = table_rel.relnamespace
      join pg_proc function_obj on function_obj.oid = trigger_obj.tgfoid
      join pg_namespace function_ns on function_ns.oid = function_obj.pronamespace
      where not trigger_obj.tgisinternal
        and table_ns.nspname = any($1::text[])
        and table_rel.relname = any($2::text[])
    `,
    [schemas, tableNames]
  );

  const result = new Map();
  rows.forEach((row) => {
    const key = `${row.table_schema}.${row.table_name}.${row.trigger_name}`;
    result.set(key, {
      schema: row.table_schema,
      table: row.table_name,
      name: row.trigger_name,
      functionSchema: row.function_schema,
      functionName: row.function_name,
      definition: row.trigger_definition,
    });
  });
  return result;
}

async function fetchIndexes(client, requiredIndexes) {
  const schemas = [...new Set(requiredIndexes.map((index) => index.schema))];
  const tableNames = [...new Set(requiredIndexes.map((index) => index.table))];

  const { rows } = await client.query(
    `
      select
        ns.nspname as schema_name,
        tbl.relname as table_name,
        idx.relname as index_name,
        index_meta.indisunique as is_unique,
        pg_get_indexdef(index_meta.indexrelid) as index_definition,
        coalesce(
          array_agg(att.attname::text order by ord.ordinality)
            filter (where att.attname is not null),
          '{}'::text[]
        ) as index_columns
      from pg_index index_meta
      join pg_class idx on idx.oid = index_meta.indexrelid
      join pg_class tbl on tbl.oid = index_meta.indrelid
      join pg_namespace ns on ns.oid = tbl.relnamespace
      left join unnest(index_meta.indkey) with ordinality as ord(attnum, ordinality) on true
      left join pg_attribute att on att.attrelid = tbl.oid and att.attnum = ord.attnum
      where ns.nspname = any($1::text[])
        and tbl.relname = any($2::text[])
      group by ns.nspname, tbl.relname, idx.relname, index_meta.indisunique, index_meta.indexrelid
    `,
    [schemas, tableNames]
  );

  const result = new Map();
  rows.forEach((row) => {
    const key = `${row.schema_name}.${row.table_name}.${row.index_name}`;
    result.set(key, {
      schema: row.schema_name,
      table: row.table_name,
      name: row.index_name,
      unique: row.is_unique,
      definition: row.index_definition ?? '',
      columns: row.index_columns,
    });
  });
  return result;
}

async function fetchSeedRows(client, requiredSeedRows) {
  const grouped = new Map();

  requiredSeedRows.forEach((row) => {
    const key = `${row.schema}.${row.table}`;
    const existing = grouped.get(key) ?? [];
    existing.push(row);
    grouped.set(key, existing);
  });

  const result = new Map();

  for (const [tableKey, rows] of grouped.entries()) {
    const [schema, table] = tableKey.split('.');
    const selectedColumns = [...new Set(rows.flatMap((row) => [
      ...Object.keys(row.match ?? {}),
      ...Object.keys(row.expect ?? {}),
    ]))];

    const sql = `select ${selectedColumns.map(quoteIdentifier).join(', ')} from ${quoteIdentifier(schema)}.${quoteIdentifier(table)}`;
    try {
      const queryResult = await client.query(sql);

      result.set(tableKey, {
        columns: selectedColumns,
        rows: queryResult.rows,
      });
    } catch (error) {
      if (error && error.code === '42P01') {
        result.set(tableKey, {
          columns: selectedColumns,
          rows: [],
        });
        continue;
      }

      throw error;
    }
  }

  return result;
}

function quoteIdentifier(identifier) {
  return `"${String(identifier).replace(/"/g, '""')}"`;
}

function matchesExpectedSeedRow(actualRow, expectedRow) {
  const match = expectedRow.match ?? {};
  const expect = expectedRow.expect ?? {};

  return Object.entries(match).every(([column, value]) => actualRow[column] === value) &&
    Object.entries(expect).every(([column, value]) => actualRow[column] === value);
}

function normalizeArray(values) {
  return Array.isArray(values) ? values : [];
}

function normalizeTriggerDefinition(definition) {
  return String(definition).replace(
    /(\b(?:execute\s+function|on)\s+)(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)\./gi,
    '$1'
  );
}

function normalizeObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function requireFiniteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number`);
  }
  return value;
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(`${label} must be a boolean`);
  }
  return value;
}

function formatFailure(error) {
  return error instanceof Error ? error.message : String(error);
}

async function queryFunctionJsonResult(client, sql, params) {
  const { rows } = await client.query(sql, params);
  return normalizeObject(rows[0]?.result);
}

async function runGuestQuotaImageSupportBehaviorCheck(client) {
  const fingerprint = `db-contract-${Date.now()}-${Math.random().toString(16).slice(2)}`;

  await client.query('BEGIN');
  try {
    const initialStatus = await queryFunctionJsonResult(
      client,
      'select public.get_guest_quota_status($1::text) as result',
      [fingerprint]
    );

    requireFiniteNumber(initialStatus.analysis_count, 'get_guest_quota_status().analysis_count');
    requireFiniteNumber(initialStatus.exploration_count, 'get_guest_quota_status().exploration_count');
    if (requireFiniteNumber(initialStatus.image_count, 'get_guest_quota_status().image_count') !== 0) {
      throw new Error('get_guest_quota_status().image_count must start at 0 for a new fingerprint');
    }
    if (requireBoolean(initialStatus.is_upgraded, 'get_guest_quota_status().is_upgraded') !== false) {
      throw new Error('get_guest_quota_status().is_upgraded must start as false for a new fingerprint');
    }

    const incrementResult = await queryFunctionJsonResult(
      client,
      'select public.increment_guest_quota($1::text, $2::text, $3::integer) as result',
      [fingerprint, 'image', 1]
    );

    if (requireBoolean(incrementResult.allowed, 'increment_guest_quota().allowed') !== true) {
      throw new Error('increment_guest_quota() must allow the first guest image claim');
    }
    if (requireFiniteNumber(incrementResult.new_count, 'increment_guest_quota().new_count') !== 1) {
      throw new Error('increment_guest_quota().new_count must be 1 after the first image claim');
    }
    if (requireBoolean(incrementResult.is_upgraded, 'increment_guest_quota().is_upgraded') !== false) {
      throw new Error('increment_guest_quota().is_upgraded must be false for a new fingerprint');
    }

    const statusAfterIncrement = await queryFunctionJsonResult(
      client,
      'select public.get_guest_quota_status($1::text) as result',
      [fingerprint]
    );
    if (requireFiniteNumber(statusAfterIncrement.image_count, 'post-increment image_count') !== 1) {
      throw new Error('get_guest_quota_status().image_count must increment after an image claim');
    }

    if (typeof incrementResult.claimed_at !== 'string' || !Number.isFinite(Date.parse(incrementResult.claimed_at))) {
      throw new Error('increment_guest_quota().claimed_at must be the reservation timestamp');
    }
    const releaseResult = await queryFunctionJsonResult(
      client,
      'select public.release_guest_quota_claim($1::text, $2::text, $3::timestamptz) as result',
      [fingerprint, 'image', incrementResult.claimed_at]
    );

    if (requireBoolean(releaseResult.released, 'release_guest_quota_claim().released') !== true) {
      throw new Error('release_guest_quota_claim().released must be true');
    }
    if (requireFiniteNumber(releaseResult.new_count, 'release_guest_quota_claim().new_count') !== 0) {
      throw new Error('release_guest_quota_claim().new_count must return to 0 after release');
    }

    const statusAfterRelease = await queryFunctionJsonResult(
      client,
      'select public.get_guest_quota_status($1::text) as result',
      [fingerprint]
    );
    if (requireFiniteNumber(statusAfterRelease.image_count, 'post-release image_count') !== 0) {
      throw new Error('get_guest_quota_status().image_count must decrement after release');
    }

    return {
      ok: true,
      details: 'guest quota RPCs support image_count claims and release semantics',
    };
  } catch (error) {
    return {
      ok: false,
      details: formatFailure(error),
    };
  } finally {
    await client.query('ROLLBACK');
  }
}

async function runGuestAnalysisIdempotencyBehaviorCheck(client) {
  const fingerprint = `db-contract-analysis-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const requestId = '3f73ab45-9a14-4db9-94a3-d24724457d9e';
  const secondRequestId = '0d38885f-52b1-4c20-a95d-fb8fb6078f3d';
  const transcriptHash = 'a'.repeat(64);

  await client.query('BEGIN');
  try {
    const firstClaim = await queryFunctionJsonResult(
      client,
      'select public.claim_guest_analysis_quota($1::text, $2::uuid, $3::integer, $4::text) as result',
      [fingerprint, requestId, 1, transcriptHash]
    );
    if (requireBoolean(firstClaim.allowed, 'first guest analysis claim allowed') !== true) {
      throw new Error('claim_guest_analysis_quota() must allow the first request');
    }
    if (requireFiniteNumber(firstClaim.new_count, 'first guest analysis claim count') !== 1) {
      throw new Error('first guest analysis claim must increment count to 1');
    }
    if (requireBoolean(firstClaim.claimed, 'first guest analysis claim claimed') !== true) {
      throw new Error('first guest analysis request must be recorded as a new claim');
    }

    const duplicateClaim = await queryFunctionJsonResult(
      client,
      'select public.claim_guest_analysis_quota($1::text, $2::uuid, $3::integer, $4::text) as result',
      [fingerprint, requestId, 1, transcriptHash]
    );
    if (requireBoolean(duplicateClaim.allowed, 'duplicate guest analysis claim allowed') !== false
        || duplicateClaim.code !== 'ANALYSIS_ALREADY_CLAIMED') {
      throw new Error('the same guest analysis request must not buy provider work twice');
    }
    if (requireFiniteNumber(duplicateClaim.new_count, 'duplicate guest analysis claim count') !== 1) {
      throw new Error('the same guest analysis request must not increment quota twice');
    }
    if (requireBoolean(duplicateClaim.duplicate, 'duplicate guest analysis claim duplicate') !== true) {
      throw new Error('the repeated guest analysis request must be identified as duplicate');
    }

    const changedTranscript = await queryFunctionJsonResult(
      client,
      'select public.claim_guest_analysis_quota($1::text, $2::uuid, $3::integer, $4::text) as result',
      [fingerprint, requestId, 1, 'b'.repeat(64)]
    );
    if (requireBoolean(changedTranscript.allowed, 'changed-transcript guest analysis claim allowed') !== false
        || changedTranscript.code !== 'ANALYSIS_TRANSCRIPT_MISMATCH'
        || requireFiniteNumber(changedTranscript.new_count, 'changed-transcript guest analysis claim count') !== 1) {
      throw new Error('a changed transcript must not reuse the prior guest analysis claim');
    }

    const secondClaim = await queryFunctionJsonResult(
      client,
      'select public.claim_guest_analysis_quota($1::text, $2::uuid, $3::integer, $4::text) as result',
      [fingerprint, secondRequestId, 1, transcriptHash]
    );
    if (requireBoolean(secondClaim.allowed, 'second guest analysis claim allowed') !== false) {
      throw new Error('a different request must still respect the exhausted quota');
    }
    if (requireFiniteNumber(secondClaim.new_count, 'second guest analysis claim count') !== 1) {
      throw new Error('a rejected request must leave guest analysis count unchanged');
    }

    return {
      ok: true,
      details: 'guest analysis receipts reject changed transcripts and repeated provider work',
    };
  } catch (error) {
    return {
      ok: false,
      details: formatFailure(error),
    };
  } finally {
    await client.query('ROLLBACK');
  }
}

async function runGuestChatIdempotencyBehaviorCheck(client) {
  const fingerprint = `db-contract-chat-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const dreamKey = 'local-dream-42';
  const requestId = '3f73ab45-9a14-4db9-94a3-d24724457d9e';
  const secondRequestId = '0d38885f-52b1-4c20-a95d-fb8fb6078f3d';

  await client.query('BEGIN');
  try {
    const firstClaim = await queryFunctionJsonResult(
      client,
      'select public.claim_guest_chat_message($1::text, $2::text, $3::uuid, $4::integer) as result',
      [fingerprint, dreamKey, requestId, 1]
    );
    if (requireBoolean(firstClaim.allowed, 'first guest chat claim allowed') !== true) {
      throw new Error('claim_guest_chat_message() must allow the first request');
    }
    if (requireFiniteNumber(firstClaim.new_count, 'first guest chat claim count') !== 1) {
      throw new Error('first guest chat request must increment the per-dream count to 1');
    }
    if (requireBoolean(firstClaim.claimed, 'first guest chat claim claimed') !== true) {
      throw new Error('first guest chat request must be recorded as a new claim');
    }

    const duplicateClaim = await queryFunctionJsonResult(
      client,
      'select public.claim_guest_chat_message($1::text, $2::text, $3::uuid, $4::integer) as result',
      [fingerprint, dreamKey, requestId, 1]
    );
    if (requireBoolean(duplicateClaim.allowed, 'duplicate guest chat claim allowed') !== true) {
      throw new Error('the same guest chat request must remain retryable');
    }
    if (requireFiniteNumber(duplicateClaim.new_count, 'duplicate guest chat claim count') !== 1) {
      throw new Error('the same guest chat request must not increment the per-dream count twice');
    }
    if (requireBoolean(duplicateClaim.duplicate, 'duplicate guest chat claim duplicate') !== true) {
      throw new Error('the repeated guest chat request must be identified as duplicate');
    }

    const secondClaim = await queryFunctionJsonResult(
      client,
      'select public.claim_guest_chat_message($1::text, $2::text, $3::uuid, $4::integer) as result',
      [fingerprint, dreamKey, secondRequestId, 1]
    );
    if (requireBoolean(secondClaim.allowed, 'second guest chat claim allowed') !== false) {
      throw new Error('a different request must respect the exhausted per-dream safety limit');
    }
    if (requireFiniteNumber(secondClaim.new_count, 'second guest chat claim count') !== 1) {
      throw new Error('a rejected request must leave the per-dream chat count unchanged');
    }

    return {
      ok: true,
      details: 'guest chat quota is claimed exactly once per dream and request UUID',
    };
  } catch (error) {
    return {
      ok: false,
      details: formatFailure(error),
    };
  } finally {
    await client.query('ROLLBACK');
  }
}

async function runBehaviorChecks(client, requiredBehaviorChecks) {
  const checks = [];
  const failures = [];

  for (const behaviorCheck of normalizeArray(requiredBehaviorChecks)) {
    const target = behaviorCheck.target || behaviorCheck.type || 'behavior check';
    let result;

    switch (behaviorCheck.type) {
      case 'guest_quota_image_support':
        result = await runGuestQuotaImageSupportBehaviorCheck(client);
        break;
      case 'guest_analysis_idempotency':
        result = await runGuestAnalysisIdempotencyBehaviorCheck(client);
        break;
      case 'guest_chat_idempotency':
        result = await runGuestChatIdempotencyBehaviorCheck(client);
        break;
      default:
        result = {
          ok: false,
          details: `unknown behavior check type: ${behaviorCheck.type}`,
        };
        break;
    }

    checks.push({
      type: 'behavior',
      target,
      ok: result.ok,
      details: result.details,
    });

    if (!result.ok) {
      failures.push(`Behavior check failed for ${target}: ${result.details}`);
    }
  }

  return { checks, failures };
}

async function runChecks(options) {
  const dbUrl = resolveDbUrl(options, process.env);
  if (!dbUrl) {
    throw new Error(
      'Missing database connection. Provide --db-url, SUPABASE_DB_URL, DATABASE_URL, or use --local.'
    );
  }

  const manifest = loadManifest(options.manifestPath);
  const client = new Client({ connectionString: dbUrl });
  await client.connect();

  try {
    const tableColumnsByTable = await fetchTableColumns(client, manifest.requiredTables ?? []);
    const functionsBySignature = await fetchFunctions(client, manifest.requiredFunctions ?? []);
    const triggersByName = await fetchTriggers(client, manifest.requiredTriggers ?? []);
    const indexesByName = await fetchIndexes(client, manifest.requiredIndexes ?? []);
    const seedRowsByTable = await fetchSeedRows(client, manifest.requiredSeedRows ?? []);
    const behaviorCheckResults = await runBehaviorChecks(client, manifest.requiredBehaviorChecks ?? []);

    const failures = [...behaviorCheckResults.failures];
    const checks = [...behaviorCheckResults.checks];

    normalizeArray(manifest.requiredTables).forEach((table) => {
      const tableKey = `${table.schema}.${table.name}`;
      const columns = tableColumnsByTable.get(tableKey);
      const missingColumns = normalizeArray(table.requiredColumns).filter((column) => !columns?.has(column));

      if (!columns) {
        failures.push(`Missing table ${tableKey}`);
        checks.push({ type: 'table', target: tableKey, ok: false, details: 'table missing' });
        return;
      }

      if (missingColumns.length > 0) {
        failures.push(`Table ${tableKey} is missing columns: ${missingColumns.join(', ')}`);
        checks.push({
          type: 'table',
          target: tableKey,
          ok: false,
          details: `missing columns: ${missingColumns.join(', ')}`,
        });
        return;
      }

      checks.push({
        type: 'table',
        target: tableKey,
        ok: true,
        details: `columns verified (${table.requiredColumns.length})`,
      });
    });

    normalizeArray(manifest.requiredFunctions).forEach((fn) => {
      const signatureKey = `${fn.schema}.${fn.name}(${fn.identityArguments ?? ''})`;
      const actual = functionsBySignature.get(signatureKey);

      if (!actual) {
        failures.push(`Missing function ${signatureKey}`);
        checks.push({ type: 'function', target: signatureKey, ok: false, details: 'function missing' });
        return;
      }

      if (fn.result && String(actual.result).toLowerCase() !== String(fn.result).toLowerCase()) {
        failures.push(
          `Function ${signatureKey} returns ${actual.result}, expected ${fn.result}`
        );
        checks.push({
          type: 'function',
          target: signatureKey,
          ok: false,
          details: `return type mismatch: ${actual.result}`,
        });
        return;
      }

      checks.push({ type: 'function', target: signatureKey, ok: true, details: `returns ${actual.result}` });
    });

    normalizeArray(manifest.requiredTriggers).forEach((trigger) => {
      const triggerKey = `${trigger.schema}.${trigger.table}.${trigger.name}`;
      const actual = triggersByName.get(triggerKey);

      if (!actual) {
        failures.push(`Missing trigger ${triggerKey}`);
        checks.push({ type: 'trigger', target: triggerKey, ok: false, details: 'trigger missing' });
        return;
      }

      const wrongFunction =
        actual.functionSchema !== trigger.functionSchema || actual.functionName !== trigger.functionName;
      if (wrongFunction) {
        failures.push(
          `Trigger ${triggerKey} points to ${actual.functionSchema}.${actual.functionName}, expected ${trigger.functionSchema}.${trigger.functionName}`
        );
        checks.push({ type: 'trigger', target: triggerKey, ok: false, details: actual.definition });
        return;
      }

      const definition = actual.definition ?? '';
      const normalizedDefinition = normalizeTriggerDefinition(definition);
      const missingDefinitionParts = normalizeArray(trigger.definitionIncludes).filter(
        (part) => !normalizedDefinition.includes(normalizeTriggerDefinition(part))
      );

      if (missingDefinitionParts.length > 0) {
        failures.push(
          `Trigger ${triggerKey} definition drifted; missing: ${missingDefinitionParts.join(' | ')}`
        );
        checks.push({ type: 'trigger', target: triggerKey, ok: false, details: actual.definition });
        return;
      }

      checks.push({ type: 'trigger', target: triggerKey, ok: true, details: actual.definition });
    });

    normalizeArray(manifest.requiredIndexes).forEach((index) => {
      const indexKey = `${index.schema}.${index.table}.${index.name}`;
      const actual = indexesByName.get(indexKey);

      if (!actual) {
        failures.push(`Missing index ${indexKey}`);
        checks.push({ type: 'index', target: indexKey, ok: false, details: 'index missing' });
        return;
      }

      if (Boolean(actual.unique) !== Boolean(index.unique)) {
        failures.push(
          `Index ${indexKey} unique=${actual.unique}, expected ${index.unique}`
        );
        checks.push({
          type: 'index',
          target: indexKey,
          ok: false,
          details: `unique mismatch; columns=${actual.columns.join(', ')}`,
        });
        return;
      }

      const expectedColumns = normalizeArray(index.columns);
      if (expectedColumns.length > 0 && actual.columns.join(',') !== expectedColumns.join(',')) {
        failures.push(
          `Index ${indexKey} columns are ${actual.columns.join(', ')}, expected ${expectedColumns.join(', ')}`
        );
        checks.push({ type: 'index', target: indexKey, ok: false, details: `columns=${actual.columns.join(', ')}` });
        return;
      }

      const missingDefinitionParts = normalizeArray(index.definitionIncludes).filter(
        (part) => !String(actual.definition).toLowerCase().includes(String(part).toLowerCase())
      );
      if (missingDefinitionParts.length > 0) {
        failures.push(
          `Index ${indexKey} definition drifted; missing: ${missingDefinitionParts.join(' | ')}`
        );
        checks.push({
          type: 'index',
          target: indexKey,
          ok: false,
          details: actual.definition || `columns=${actual.columns.join(', ')}`,
        });
        return;
      }

      checks.push({
        type: 'index',
        target: indexKey,
        ok: true,
        details: actual.definition || `${actual.unique ? 'unique' : 'non-unique'} on ${actual.columns.join(', ')}`,
      });
    });

    normalizeArray(manifest.requiredSeedRows).forEach((seedRow) => {
      const tableKey = `${seedRow.schema}.${seedRow.table}`;
      const actualRows = seedRowsByTable.get(tableKey)?.rows ?? [];
      const description = `${tableKey} ${JSON.stringify(seedRow.match)}`;
      const actual = actualRows.find((row) => matchesExpectedSeedRow(row, seedRow));

      if (!actual) {
        failures.push(
          `Missing or incorrect seed row for ${tableKey}: match=${JSON.stringify(seedRow.match)} expect=${JSON.stringify(seedRow.expect)}`
        );
        checks.push({ type: 'seed', target: description, ok: false, details: 'row missing or values drifted' });
        return;
      }

      checks.push({ type: 'seed', target: description, ok: true, details: JSON.stringify(seedRow.expect) });
    });

    return {
      ok: failures.length === 0,
      manifestPath: options.manifestPath,
      dbUrlSource: options.dbUrl
        ? '--db-url'
        : process.env.SUPABASE_DB_URL
          ? 'SUPABASE_DB_URL'
          : process.env.DATABASE_URL
            ? 'DATABASE_URL'
            : process.env.SUPABASE_LOCAL_DB_URL
              ? 'SUPABASE_LOCAL_DB_URL'
              : LOCAL_STATUS_COMMAND,
      database: sanitizeDbUrl(dbUrl),
      checkCount: checks.length,
      failures,
      checks,
    };
  } finally {
    await client.end();
  }
}

function sanitizeDbUrl(dbUrl) {
  try {
    const parsed = new URL(dbUrl);
    if (parsed.password) parsed.password = '***';
    return parsed.toString();
  } catch {
    return 'unparseable-db-url';
  }
}

function printSummary(report, asJson) {
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log(`DB contract manifest: ${report.manifestPath}`);
  console.log(`Database: ${report.database}`);
  console.log(`Connection source: ${report.dbUrlSource}`);
  console.log(`Checks executed: ${report.checkCount}`);

  if (report.ok) {
    console.log('Status: PASS');
    return;
  }

  console.log('Status: FAIL');
  report.failures.forEach((failure) => {
    console.log(`- ${failure}`);
  });
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const report = await runChecks(options);
  printSummary(report, options.json);
  process.exit(report.ok ? 0 : 1);
}

if (require.main === module) {
  main().catch((error) => {
    const connectionHint = error.code === 'ECONNREFUSED'
      ? ' Start local Supabase with `npx supabase start` or pass a reachable --db-url.'
      : '';
    console.error(`DB contract check failed: ${error.message}.${connectionHint}`);
    process.exit(1);
  });
}

module.exports = {
  LOCAL_STATUS_COMMAND,
  DEFAULT_MANIFEST_PATH,
  loadManifest,
  normalizeTriggerDefinition,
  parseArgs,
  parseStatusEnv,
  readLocalStackDbUrl,
  resolveDbUrl,
  runChecks,
  runBehaviorChecks,
  runGuestAnalysisIdempotencyBehaviorCheck,
  runGuestChatIdempotencyBehaviorCheck,
  runGuestQuotaImageSupportBehaviorCheck,
  sanitizeDbUrl,
};
