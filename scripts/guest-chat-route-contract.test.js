'use strict';
/* global __dirname, describe, expect, it */

const fs = require('fs');
const path = require('path');

const chatRoute = fs.readFileSync(
  path.resolve(__dirname, '..', 'supabase', 'functions', 'api', 'routes', 'chat.ts'),
  'utf8'
);
const migrationsDir = path.resolve(__dirname, '..', 'supabase', 'migrations');

// The Deno route cannot run under Jest: its call and the SQL function it names are read as
// files. PostgREST resolves an rpc by its argument names, so a call whose names differ from
// the latest definition finds no function at runtime.
function latestSqlParameters(name) {
  const definition = new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+public\\.${name}\\s*\\(([^)]*)\\)`, 'i');
  const latest = fs.readdirSync(migrationsDir).filter((file) => file.endsWith('.sql')).sort()
    .map((file) => fs.readFileSync(path.join(migrationsDir, file), 'utf8').match(definition))
    .filter(Boolean)
    .at(-1);
  return latest ? [...latest[1].matchAll(/\b(p_\w+)\s+\w+/g)].map((match) => match[1]) : [];
}

describe('guest chat entitlement route contract', () => {
  it('claims the per-dream safety allowance instead of exploration per message', () => {
    const call = chatRoute.match(/adminClient\.rpc\(\s*'claim_guest_chat_message',\s*\{([^}]*)\}/);
    const routeArguments = call ? [...call[1].matchAll(/\b(p_\w+)\s*:/g)].map((match) => match[1]) : [];

    // Counted per dream and idempotent per request, with exactly the arguments the SQL takes.
    expect(routeArguments).toEqual(expect.arrayContaining(['p_dream_key', 'p_request_id']));
    expect([...routeArguments].sort()).toEqual([...latestSqlParameters('claim_guest_chat_message')].sort());
    // No quota of a type (exploration) is claimed by the chat route, whatever the quoting.
    expect(chatRoute).not.toMatch(/\bp_quota_type\s*:/);
  });
});
