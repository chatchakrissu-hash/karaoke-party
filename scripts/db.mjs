// Applies supabase/migrations to the owner's project through the Supabase Management API.
//
//   node scripts/db.mjs status                    read only: which project, what is applied, what is missing
//   node scripts/db.mjs apply --project=<ref>     applies what is missing, one transaction per file
//   node scripts/db.mjs guests --project=<ref>    lets people in without an account, 200 an hour per IP address
//
// The project comes from NEXT_PUBLIC_SUPABASE_URL in .env.local and the token (PAT) from
// SUPABASE_ACCESS_TOKEN in .env.tools.local. Values in these files win over anything exported on
// the machine for another project. The token is never printed. `apply` wants the project typed out
// again, so nobody migrates the wrong database by habit.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { parseEnv } from 'node:util'

const root = process.env.DB_SCRIPT_ROOT ?? path.join(import.meta.dirname, '..')     // the tests point this at a scratch folder
const stop = (why) => { console.error('หยุด: ' + why); process.exit(1) }
const read = (f) => (existsSync(path.join(root, f)) ? parseEnv(readFileSync(path.join(root, f), 'utf8')) : {})

const app = read('.env.local'), tools = read('.env.tools.local')
const api = tools.SUPABASE_API_URL || 'https://api.supabase.com'
const token = tools.SUPABASE_ACCESS_TOKEN?.trim()
const ref = (app.NEXT_PUBLIC_SUPABASE_URL ?? '').trim().match(/^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/)?.[1]
const [command = 'status', ...flags] = process.argv.slice(2)

if (!ref) stop('NEXT_PUBLIC_SUPABASE_URL ใน .env.local ยังว่างหรือไม่ใช่รูปแบบ https://<ref>.supabase.co')
if (!token) stop('SUPABASE_ACCESS_TOKEN ใน .env.tools.local ยังว่าง')

async function call(method, where, body) {
  let r
  try {
    r = await fetch(`${api}/v1/projects/${ref}${where}`, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(60_000) })
  } catch (e) { stop('ติดต่อ Supabase ไม่ได้: ' + e.message) }
  const text = await r.text()
  if (r.status === 401) stop('Supabase ไม่รับ token นี้ ตรวจ SUPABASE_ACCESS_TOKEN อีกครั้ง')
  if (r.status === 403 || r.status === 404) stop(`token นี้เข้าโปรเจกต์ ${ref} ไม่ได้ ตรวจว่าเป็นบัญชีเดียวกัน`)
  const out = text ? JSON.parse(text) : null
  if (!r.ok) throw new Error(out?.message ?? 'HTTP ' + r.status)
  return out
}
const sql = (query) => call('POST', '/database/query', { query })
const quote = (s) => `'${s.replaceAll("'", "''")}'`

const project = await call('GET', '')
console.log(`โปรเจกต์: ${project.name} (${ref}) ภูมิภาค ${project.region} สถานะ ${project.status}`)

// same table the Supabase CLI uses, so its history stays true whoever applies the next file
const [{ ready }] = await sql(`select to_regclass('supabase_migrations.schema_migrations') is not null as ready`)
const done = new Set(ready ? (await sql('select version from supabase_migrations.schema_migrations')).map((r) => r.version) : [])
const dir = path.join(root, 'supabase', 'migrations')
const files = readdirSync(dir).filter((f) => /^\d{14}_\w+\.sql$/.test(f)).sort().map((file) => ({ file, version: file.slice(0, 14), name: file.slice(15, -4) }))
const missing = files.filter((f) => !done.has(f.version))
for (const f of files) console.log(`${done.has(f.version) ? 'มีแล้ว ' : 'ยังไม่มี'} ${f.file}`)

// pasted into the SQL Editor by hand: the tables exist but nothing recorded it
const [seen] = await sql(`select to_regclass('private.rooms') is not null as rooms, to_regprocedure('public.jump_song(bigint,boolean,bigint)') is not null as jump, to_regprocedure('public.attach_tv(text)') is not null as phone,
  to_regprocedure('public.my_rooms()') is not null as mine, to_regprocedure('public.seek(uuid,bigint,numeric)') is not null as seek, to_regprocedure('public.say(uuid,text)') is not null as say,
  to_regprocedure('public.pass_cheers(uuid,jsonb)') is not null as pass, to_regprocedure('public.set_listen(uuid,boolean)') is not null as listen, to_regprocedure('public.set_countdown(uuid,boolean,boolean)') is not null as count,
  (select count(*)::int from pg_tables where schemaname = 'public') as others`)
const byHand = [seen.rooms && '20261225000000', seen.jump && '20261225010000', seen.phone && '20261225020000', seen.mine && '20261226000000', seen.seek && '20261226010000', seen.say && '20261226020000', seen.pass && '20261226030000', seen.listen && '20261227000000', seen.count && '20261227010000'].filter((v) => v && !done.has(v))
if (byHand.length) console.log(`เคยรันด้วยมือใน SQL Editor แล้ว: ${byHand.join(', ')} (apply จะจดบันทึกให้โดยไม่รันซ้ำ)`)
if (seen.others) console.log(`ข้อควรระวัง: โปรเจกต์นี้มีตารางอื่นใน public อยู่แล้ว ${seen.others} ตาราง`)

const auth = await call('GET', '/config/auth')                                  // holds secrets too: only these two are ever shown
console.log(`เข้าแบบไม่สมัครสมาชิก: ${auth.external_anonymous_users_enabled ? 'เปิด' : 'ปิดอยู่ ต้องเปิดก่อนใช้งาน'} · เพดาน ${auth.rate_limit_anonymous_users} คน/ชั่วโมงต่อ IP`)

if (command === 'status') process.exit(0)
if (command !== 'apply' && command !== 'guests') stop('คำสั่งมีแค่ status, apply และ guests')
if (!flags.includes('--project=' + ref)) stop(`ยืนยันโปรเจกต์ก่อน: node scripts/db.mjs ${command} --project=${ref}`)
if (command === 'guests') {
  const now = await call('PATCH', '/config/auth', { external_anonymous_users_enabled: true, rate_limit_anonymous_users: 200 })
  if (now.external_anonymous_users_enabled !== true || now.rate_limit_anonymous_users !== 200) stop('Supabase ไม่ได้บันทึกค่าที่ตั้ง')
  console.log('ตั้งแล้ว: เข้าแบบไม่สมัครสมาชิก เปิด · เพดาน 200 คน/ชั่วโมงต่อ IP')
  process.exit(0)
}
if (!missing.length) { console.log('ฐานข้อมูลเป็นปัจจุบันแล้ว'); process.exit(0) }

const HISTORY = `create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text not null primary key, statements text[], name text);`
for (const f of missing) {
  const body = byHand.includes(f.version) ? '' : readFileSync(path.join(dir, f.file), 'utf8')
  try {
    await sql(`begin;\n${body}\n${HISTORY}\ninsert into supabase_migrations.schema_migrations (version, name) values (${quote(f.version)}, ${quote(f.name)});\ncommit;`)
  } catch (e) { stop(`${f.file} ไม่ผ่าน ไม่มีอะไรจากไฟล์นี้ถูกบันทึก\n${e.message}`) }
  console.log(`${body ? 'apply แล้ว' : 'จดบันทึกแล้ว'} ${f.file}`)
}

const [check] = await sql(`select (select count(*)::int from pg_tables where schemaname = 'private' and tablename in ('settings','rooms','members','songs','votes','search_cache','search_log') and rowsecurity) as tables,
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and has_function_privilege('anon', p.oid, 'execute')) as open`)
if (check.tables !== 7 || check.open !== 0) stop(`ตรวจหลัง apply ไม่ผ่าน: ตารางที่ล็อกไว้ ${check.tables}/7 ฟังก์ชันภายในที่เปิดให้คนนอก ${check.open}`)
console.log('ตรวจแล้ว: ตารางครบ 7 ตารางและล็อกทุกตาราง')
