// scripts/db.mjs touches the owner's real database, so it is rehearsed here against a stand-in for
// the Management API that runs every query in a throwaway Postgres.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { cpSync, mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { openDb } from '../scripts/local-db.mjs'

const REF = 'abcdefghijklmnopqrst', TOKEN = 'sbp_test_only_not_a_real_token'
const repo = path.join(import.meta.dirname, '..')
const FILES = readdirSync(path.join(repo, 'supabase', 'migrations')).filter((f) => f.endsWith('.sql')).length
let db, server, root

before(async () => {
  server = http.createServer(async (req, res) => {
    let text = ''; for await (const c of req) text += c
    const reply = (s, b) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)) }
    if (req.headers.authorization !== 'Bearer ' + TOKEN) return reply(401, { message: 'no' })
    if (!req.url.startsWith('/v1/projects/' + REF)) return reply(404, { message: 'no' })
    if (req.url.endsWith('/config/auth')) return reply(200, { external_anonymous_users_enabled: false, rate_limit_anonymous_users: 30, smtp_pass: 'must-not-appear' })
    if (!req.url.endsWith('/database/query')) return reply(200, { name: 'ทดสอบ', region: 'ap-southeast-1', status: 'ACTIVE_HEALTHY' })
    try { reply(201, (await db.exec(JSON.parse(text).query)).at(-1)?.rows ?? []) } catch (e) { await db.exec('rollback').catch(() => {}); reply(400, { message: e.message }) }
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  root = mkdtempSync(path.join(tmpdir(), 'karaoke-db-'))
  mkdirSync(path.join(root, 'supabase'))
})
after(async () => { server.close(); await db?.close(); rmSync(root, { recursive: true, force: true }) })

/** A fresh database and a scratch copy of the migrations. */
async function fresh() {
  await db?.close(); db = await openDb({ migrate: false })
  rmSync(path.join(root, 'supabase', 'migrations'), { recursive: true, force: true })
  cpSync(path.join(repo, 'supabase', 'migrations'), path.join(root, 'supabase', 'migrations'), { recursive: true })
  env()
}
const env = (ref = REF, token = TOKEN) => {
  writeFileSync(path.join(root, '.env.local'), `NEXT_PUBLIC_SUPABASE_URL=${ref && `https://${ref}.supabase.co`}\n`)
  writeFileSync(path.join(root, '.env.tools.local'), `SUPABASE_ACCESS_TOKEN=${token}\nSUPABASE_API_URL=http://127.0.0.1:${server.address().port}\n`)
}
const run = (...args) => new Promise((done) => execFile(process.execPath, [path.join(repo, 'scripts', 'db.mjs'), ...args],
  { env: { ...process.env, DB_SCRIPT_ROOT: root, SUPABASE_ACCESS_TOKEN: 'another-projects-token' } },
  (e, out, err) => { assert.ok(!(out + err).includes(TOKEN) && !(out + err).includes('must-not-appear'), 'a secret was printed'); done({ code: e?.code ?? 0, text: out + err }) }))
const count = async (q) => (await db.query(q)).rows[0].n

test('status changes nothing, apply runs each file once, a second apply does nothing', async () => {
  await fresh()
  const s = await run('status')
  assert.equal(s.code, 0); assert.equal(s.text.match(/ยังไม่มี/g).length, FILES); assert.match(s.text, /ปิดอยู่/)
  assert.equal(await count(`select count(*)::int as n from pg_tables where schemaname = 'private'`), 0)
  const a = await run('apply', '--project=' + REF)
  assert.equal(a.code, 0, a.text); assert.match(a.text, /ตารางครบ 7 ตาราง/)
  assert.equal(await count('select count(*)::int as n from supabase_migrations.schema_migrations'), FILES)
  assert.match((await run('apply', '--project=' + REF)).text, /เป็นปัจจุบันแล้ว/)
})

test('it refuses without a confirmed project, a token, or an address', async () => {
  await fresh()
  assert.equal((await run('apply')).code, 1)
  assert.equal((await run('apply', '--project=zzzzzzzzzzzzzzzzzzzz')).code, 1)
  env(REF, ''); assert.match((await run('status')).text, /SUPABASE_ACCESS_TOKEN .*ยังว่าง/)
  env(REF, 'wrong'); assert.match((await run('status')).text, /ไม่รับ token/)
  env(''); assert.match((await run('status')).text, /NEXT_PUBLIC_SUPABASE_URL/)
  assert.equal(await count(`select count(*)::int as n from pg_tables where schemaname = 'private'`), 0)
})

test('a file that fails leaves nothing behind', async () => {
  await fresh()
  writeFileSync(path.join(root, 'supabase', 'migrations', '20991231000000_broken.sql'), 'create table private.half (id int);\nselect 1/0;\n')
  const r = await run('apply', '--project=' + REF)
  assert.equal(r.code, 1); assert.match(r.text, /20991231000000_broken\.sql ไม่ผ่าน/)
  assert.equal(await count(`select count(*)::int as n from pg_tables where tablename = 'half'`), 0)
  assert.equal(await count('select count(*)::int as n from supabase_migrations.schema_migrations'), FILES)
})

test('files already pasted into the SQL Editor are recorded, not run again', async () => {
  await db?.close(); db = await openDb(); env()
  rmSync(path.join(root, 'supabase', 'migrations', '20991231000000_broken.sql'), { force: true })
  assert.match((await run('status')).text, /เคยรันด้วยมือ/)
  const a = await run('apply', '--project=' + REF)
  assert.equal(a.code, 0, a.text); assert.equal(a.text.match(/จดบันทึกแล้ว/g).length, FILES)
})
