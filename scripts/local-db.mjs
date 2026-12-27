// A Postgres inside this process that runs the real migration files. In memory for the tests and `npm run local`;
// in a folder for the Windows program, where rooms outlive a restart.
// Only the parts Supabase itself provides (roles, auth.uid, realtime.send) are stood in for.
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const SUPABASE_PARTS = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  create schema auth; grant usage on schema auth to anon, authenticated, service_role;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create schema realtime; grant usage on schema realtime to anon, authenticated, service_role;
  create table realtime.messages (id bigint generated always as identity, topic text, extension text, event text, payload jsonb, private boolean, inserted_at timestamptz default now());
  alter table realtime.messages enable row level security;
  grant select, insert on realtime.messages to authenticated;
  create function realtime.topic() returns text language sql stable as $$ select nullif(current_setting('realtime.topic', true), '') $$;
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql security definer as
    $$ insert into realtime.messages (topic, extension, event, payload, private) values (topic, 'broadcast', event, payload, private) $$;
  create schema local; create table local.applied (name text primary key);
`

/** `dir` keeps the database in that folder; a newer version of the app adds only the migrations it does not have yet. */
export async function openDb({ migrate = true, dir } = {}) {
  const db = await PGlite.create(dir)
  try {
    const { rows: [{ old }] } = await db.query(`select to_regclass('local.applied') is not null as old`)
    if (!old) await db.transaction((tx) => tx.exec(SUPABASE_PARTS))
    if (!migrate) return db
    const done = new Set((await db.query('select name from local.applied')).rows.map((r) => r.name))
    const from = new URL('../supabase/migrations/', import.meta.url)
    for (const f of readdirSync(from).filter((f) => f.endsWith('.sql') && !done.has(f)).sort()) {
      await db.transaction(async (tx) => { await tx.exec(readFileSync(new URL(f, from), 'utf8')); await tx.query('insert into local.applied values ($1)', [f]) })
    }
    return db
  } catch (e) { await db.close().catch(() => {}); throw e }
}

/** Run one statement as a signed-in visitor, exactly as the API would. `uid` null = not signed in. */
export function as(db, uid, sql, params = [], role = uid ? 'authenticated' : 'anon') {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? ''])
    await tx.exec(`set local role ${role}`)
    return (await tx.query(sql, params)).rows
  })
}

/** Call a public function by name with named arguments. The names become part of the statement, so they may only be names. */
export async function rpc(db, uid, fn, args = {}, role) {
  const keys = Object.keys(args)
  if (![fn, ...keys].every((k) => /^[a-z][a-z0-9_]{0,60}$/.test(k))) throw Object.assign(new Error('no such function'), { code: 'PGRST202' })
  const list = keys.map((k, i) => `${k} => $${i + 1}`).join(', ')
  const rows = await as(db, uid, `select public.${fn}(${list}) as out`, keys.map((k) => (args[k] !== null && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k])), role)
  return rows[0]?.out ?? null
}

/** May this visitor listen to this topic? Asks the policy itself. */
export async function mayListen(db, uid, topic) {
  return db.transaction(async (tx) => {
    await tx.query(`insert into realtime.messages (topic, extension, event) values ($1, 'broadcast', 'probe')`, [topic])
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('realtime.topic', $2, true)`, [uid ?? '', topic])
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`)
    const seen = (await tx.query(`select count(*)::int as n from realtime.messages where event = 'probe' and topic = $1`, [topic]).catch(() => ({ rows: [{ n: 0 }] }))).rows[0].n > 0
    await tx.rollback()
    return seen
  })
}
