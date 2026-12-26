// scripts/doctor.mjs is what an AI assistant reads instead of the file with the keys, so it must be right and must not talk.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'

const repo = path.join(import.meta.dirname, '..'), KEY = 'not-a-real-key-made-for-this-test'
let root, server, there = { guests: true, missing: [] }
before(async () => {
  root = mkdtempSync(path.join(tmpdir(), 'karaoke-doctor-'))
  mkdirSync(path.join(root, 'node_modules', 'next'), { recursive: true }); cpSync(path.join(repo, 'supabase', 'migrations'), path.join(root, 'supabase', 'migrations'), { recursive: true })
  server = http.createServer((req, res) => {
    const reply = (s, b) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)) }
    if (req.headers.apikey !== KEY) return reply(401, { message: 'no' })
    if (req.url === '/auth/v1/settings') return reply(200, { external: { anonymous_users: there.guests } })
    const fn = req.url.split('/').pop()
    return there.missing.includes(fn) ? reply(404, { code: 'PGRST202', message: 'not found' }) : reply(401, { code: '42501', message: 'permission denied for function ' + fn })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
})
after(() => { server.close(); rmSync(root, { recursive: true, force: true }) })
const env = (url, key, more = '') => writeFileSync(path.join(root, '.env.local'), `NEXT_PUBLIC_SUPABASE_URL=${url}\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${key}\n${more}`)
const here = () => `http://127.0.0.1:${server.address().port}`
const run = () => new Promise((done) => execFile(process.execPath, [path.join(repo, 'scripts', 'doctor.mjs')], { env: { ...process.env, DOCTOR_ROOT: root } }, (e, out, err) => {
  const text = out + err; assert.ok(!text.includes(KEY) && !text.includes('hush') && !text.includes(here()), 'a value was printed'); done({ code: e?.code ?? 0, text, next: text.match(/ทำต่อ: (.*)/)?.[1] ?? '' })
}))

test('doctor names the next step at every stage of an installation, and never a value', async () => {
  let r = await run(); assert.equal(r.code, 1); assert.match(r.next, /\.env\.example/)
  env('', ''); r = await run(); assert.match(r.next, /NEXT_PUBLIC_SUPABASE_URL/)
  env('https://example.com/rest/v1', KEY); r = await run(); assert.match(r.text, /ผิดรูปแบบ/)
  env(here(), 'sb_secret_hush'); r = await run(); assert.match(r.text, /เป็น secret key ห้ามใช้ตรงนี้/); assert.match(r.next, /ลบ secret key/)
  env(here(), 'another-key-hush'); r = await run(); assert.match(r.text, /ไม่รับคีย์นี้/)
  env(here(), KEY)
  there = { guests: false, missing: ['say', 'set_wide'] }; r = await run()
  assert.match(r.text, /ยังขาด 2 ไฟล์: 20261226010000_tv_controls\.sql, 20261226020000_more_cheers\.sql/); assert.match(r.next, /SQL Editor/)
  there = { guests: false, missing: [] }; r = await run(); assert.match(r.next, /Allow anonymous sign-ins/)
  there = { guests: true, missing: [] }; r = await run(); assert.equal(r.code, 0, r.text); assert.match(r.text, /พร้อมแล้ว/); assert.match(r.text, /ค้นใน YouTube: ปิดอยู่ \(ไม่ใส่ก็ได้/)
  env(here(), KEY, 'YOUTUBE_API_KEY=hush\n'); r = await run(); assert.equal(r.code, 0); assert.match(r.text, /ยังขาด SUPABASE_SECRET_KEY/)
})

test('doctor knows a proof for every database file there is', async () => {
  env(here(), KEY); there = { guests: true, missing: [] }
  assert.doesNotMatch((await run()).text, /เพิ่มมาใหม่/)
})
