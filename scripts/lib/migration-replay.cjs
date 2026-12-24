'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

const MIGRATIONS = path.join(__dirname, '../../supabase/migrations');

/** What the hosted platform provides before the first migration: only what the migrations name. */
const PLATFORM = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create role supabase_auth_admin; create role supabase_storage_admin; create role supabase_admin;
  create schema extensions; create schema auth; create schema storage; create schema vault; create schema cron; create schema net;
  grant usage on schema auth, storage, extensions to anon, authenticated, service_role;
  create table auth.users (
    id uuid primary key, email text, created_at timestamptz default now(), updated_at timestamptz default now(),
    raw_app_meta_data jsonb default '{}', raw_user_meta_data jsonb default '{}', is_anonymous boolean default false
  );
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.role() returns text language sql stable as $$ select auth.jwt()->>'role' $$;
  create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, created_at timestamptz default now(), metadata jsonb);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
  create table vault.decrypted_secrets (name text, decrypted_secret text);
  create table cron.job (jobid bigint generated always as identity primary key, jobname text unique, schedule text, command text,
    active boolean default true, username text default current_user, database text default current_database());
  create table cron.job_run_details (runid bigint, jobid bigint, status text, end_time timestamptz, start_time timestamptz);
  create function cron.schedule(p_name text, p_schedule text, p_command text) returns bigint language sql as $$
    insert into cron.job (jobname, schedule, command) values (p_name, p_schedule, p_command)
    on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
  create function cron.unschedule(p_id bigint) returns boolean language sql as $$ delete from cron.job where jobid = p_id returning true $$;
  create function cron.alter_job(job_id bigint, schedule text default null, command text default null, database text default null,
    username text default null, active boolean default null) returns void language sql as $$
    update cron.job j set schedule = coalesce($2, j.schedule), command = coalesce($3, j.command), active = coalesce($6, j.active) where j.jobid = $1 $$;
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 5000)
    returns bigint language sql as $$ select 1::bigint $$;
`;

/**
 * An in-memory PostgreSQL holding every tracked migration, up to `through` when
 * given. Synthetic data only: no hosted database, no credentials.
 */
async function replayMigrations({ through } = {}) {
  const db = new PGlite();
  await db.exec(PLATFORM);
  const names = fs.readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql')).sort();
  const last = through ? names.findIndex((name) => name.startsWith(through)) : names.length - 1;
  if (last < 0) throw new Error(`Unknown migration ${through}`);
  for (const name of names.slice(0, last + 1)) await applyMigration(db, name);
  return db;
}

async function applyMigration(db, prefix) {
  const name = fs.readdirSync(MIGRATIONS).find((file) => file.startsWith(prefix) && file.endsWith('.sql'));
  if (!name) throw new Error(`Unknown migration ${prefix}`);
  // The platform installs these extensions; PostgreSQL's own gen_random_uuid stands in for them.
  const sql = fs.readFileSync(path.join(MIGRATIONS, name), 'utf8')
    .replace(/create extension if not exists[^;]*;/gi, '');
  try {
    await db.exec(sql);
  } catch (error) {
    throw new Error(`${name}: ${error.message}`, { cause: error });
  }
}

module.exports = { applyMigration, replayMigrations };
