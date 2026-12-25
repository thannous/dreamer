'use strict';
/* global __dirname */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

test('only the ingest role increments a weekly counter and only mature, protected totals leave PostgreSQL', async () => {
  const db = new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role; create schema analytics_private; grant usage on schema analytics_private to service_role;');
    await db.exec(fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261223153000_noctalia_first_week.sql'), 'utf8'));
    for (const role of ['anon', 'authenticated']) {
      const row = (await db.query("select has_function_privilege($1,'public.count_noctalia_first_week(date,text)','execute') as write, has_table_privilege($1,'analytics_private.noctalia_journey_report','select') as read", [role])).rows[0];
      assert.deepEqual(row, { write: false, read: false });
    }
    const monday = "date_trunc('week', now() at time zone 'UTC')::date";
    await db.exec('set role service_role');
    await assert.rejects(db.exec('select * from analytics_private.noctalia_first_week'));
    await assert.rejects(db.exec("select public.count_noctalia_first_week("+monday+",'restore')"));
    await assert.rejects(db.exec("select public.count_noctalia_first_week("+monday+"-21,'saved')"));
    await db.exec("select public.count_noctalia_first_week("+monday+",'opened') from generate_series(1,20)");
    const report = 'select * from analytics_private.noctalia_journey_report order by start';
    assert.deepEqual((await db.query(report)).rows, []);
    await db.exec('reset role');
    assert.equal(Number((await db.query('select opened from analytics_private.noctalia_first_week')).rows[0].opened),20);
    await db.exec("insert into analytics_private.noctalia_first_week values ("+monday+"-21,100,75,60,35,20,30),("+monday+"-28,28,21,17,14,2,9),("+monday+"-35,9,3,2,1,1,2),("+monday+"-42,80,40,26,12,3,38)");
    await db.exec('set role service_role');
    const { rows } = await db.query(report);
    assert.equal(rows.length, 3);
    const metrics = ['opened','saved','offer','checkout','plus','returned'];
    assert.deepEqual(rows.map(row=>metrics.map(k=>row[k]===null?null:Number(row[k]))), [
      [80,40,26,12,null,null],[28,null,null,null,null,null],[100,75,60,35,20,30],
    ]);
    assert.deepEqual(Object.keys(rows[0]).sort(), [...metrics,'channel','version','start','end'].sort());
  } finally { await db.close(); }
});
