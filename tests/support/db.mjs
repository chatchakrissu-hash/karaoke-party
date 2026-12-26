// A throwaway Postgres in memory that runs the real migration file.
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
`

export async function openDb({ migrate = true } = {}) {
  const db = await PGlite.create()
  await db.exec(SUPABASE_PARTS)
  if (!migrate) return db
  const dir = new URL('../../supabase/migrations/', import.meta.url)
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'))
  return db
}

/** Run one statement as a signed-in visitor, exactly as the API would. `uid` null = not signed in. */
export function as(db, uid, sql, params = [], role = uid ? 'authenticated' : 'anon') {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? ''])
    await tx.exec(`set local role ${role}`)
    return (await tx.query(sql, params)).rows
  })
}

/** Call a public function by name with named arguments. */
export async function rpc(db, uid, fn, args = {}, role) {
  const keys = Object.keys(args)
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
