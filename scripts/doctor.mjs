// npm run doctor      what is ready, what is missing, and the one thing to do next.
//
// Read only: it changes nothing here or in Supabase and creates no guests. Values are never printed,
// only whether they are there, so its output is safe to paste anywhere, including to an AI assistant.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as util from 'node:util'                        // not { parseEnv }: on an old Node that line would crash before the version could be checked

const root = process.env.DOCTOR_ROOT ?? fileURLToPath(new URL('..', import.meta.url))      // the tests point this at a scratch folder
const read = (f) => (existsSync(path.join(root, f)) ? util.parseEnv(readFileSync(path.join(root, f), 'utf8')) : null)
let next = ''
const line = (ok, text, todo = '') => { console.log(`${ok === true ? '✓' : ok === false ? '✗' : '–'} ${text}`); if (ok === false && !next) next = todo }

const [major, minor] = process.versions.node.split('.').map(Number)
const newEnough = major > 22 || (major === 22 && minor >= 18)
line(newEnough, `Node.js ${process.versions.node} (ต้องใช้ 22.18 ขึ้นไป)`, 'ติดตั้ง Node.js รุ่น LTS จาก https://nodejs.org แล้วเปิดเทอร์มินัลใหม่')
if (!newEnough) { console.log(`\nทำต่อ: ${next}`); process.exit(1) }
line(existsSync(path.join(root, 'node_modules', 'next')), 'ติดตั้งแพ็กเกจแล้ว', 'รัน npm install')

const env = read('.env.local')
line(env !== null, 'มีไฟล์ .env.local', 'คัดลอก .env.example เป็น .env.local แล้วใส่ค่า (ถ้าแค่อยากลอง รัน npm run local ได้เลย ไม่ต้องใช้ไฟล์นี้)')
const value = (k) => (env?.[k] ?? '').trim()
const url = value('NEXT_PUBLIC_SUPABASE_URL').replace(/\/+$/, ''), key = value('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')
const local = /^http:\/\/127\.0\.0\.1:\d+$/.test(url)
const goodUrl = local || /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)
if (env) {
  line(goodUrl, 'NEXT_PUBLIC_SUPABASE_URL ' + (url ? (goodUrl ? 'มีแล้ว' : 'ผิดรูปแบบ') : 'ยังว่าง'), 'ใส่ NEXT_PUBLIC_SUPABASE_URL ใน .env.local รูปแบบ https://<20 ตัว>.supabase.co ไม่มี /rest ต่อท้าย')
  const secret = key.startsWith('sb_secret_')
  line(Boolean(key) && !secret, 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ' + (secret ? 'เป็น secret key ห้ามใช้ตรงนี้ เพราะทุกคนที่เปิดเว็บจะเห็น' : key ? 'มีแล้ว' : 'ยังว่าง'),
    secret ? 'เปลี่ยนเป็น Publishable key แล้วลบ secret key ตัวนั้นทิ้งใน Supabase' : 'ใส่ Publishable key จาก Supabase → Project Settings → API Keys')
}

// Each file is known by a function it adds. Asked without signing in, the database refuses to run it,
// which still tells "it exists" (permission denied) from "no such function" (PGRST202).
const uuid = '00000000-0000-4000-8000-000000000000'
const PROOF = {
  '20261225000000': ['peek_room', { p_code: 'AAAAAA' }], '20261225010000': ['set_order', { p_room: uuid, p_order: 'booked' }], '20261225020000': ['attach_tv', { p_code: 'AAAAAA' }],
  '20261226000000': ['my_rooms', {}], '20261226010000': ['set_wide', { p_room: uuid, p_wide: true }], '20261226020000': ['say', { p_room: uuid, p_text: '-' }],
  '20261226030000': ['pass_cheers', { p_room: uuid, p_cheers: [] }], '20261227000000': ['set_listen', { p_room: uuid, p_listen: false }],
  '20261227010000': ['set_countdown', { p_room: uuid, p_standby: false, p_test: false }],
  '20261230000000': ['swap_song', { p_room: uuid, p_song: 0, p_video: 'AAAAAAAAAAA', p_title: '-' }],
}
if (goodUrl && key && !key.startsWith('sb_secret_')) {
  const ask = (where, body) => fetch(url + where, { method: body ? 'POST' : 'GET', headers: { apikey: key, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15_000) })
  try {
    const auth = await ask('/auth/v1/settings')
    line(auth.ok, auth.ok ? 'ติดต่อ Supabase ได้ คีย์ใช้ได้' : `Supabase ไม่รับคีย์นี้ (${auth.status})`, 'ตรวจว่า URL กับ Publishable key มาจากโปรเจกต์เดียวกัน')
    if (auth.ok) {
      const missing = []
      for (const f of readdirSync(path.join(root, 'supabase', 'migrations')).filter((f) => /^\d{14}_\w+\.sql$/.test(f)).sort()) {
        const [fn, args] = PROOF[f.slice(0, 14)] ?? []
        if (!fn) { line(null, `${f} เพิ่มมาใหม่ ตรวจจากตรงนี้ไม่ได้ ดูด้วย node scripts/db.mjs status`); continue }
        const r = await ask('/rest/v1/rpc/' + fn, args), b = await r.json().catch(() => null)
        if (b?.code === 'PGRST202') missing.push(f)
        else if (b?.code !== '42501' && !r.ok) line(null, `${f} ตรวจไม่ได้ (${b?.code ?? r.status})`)
      }
      line(!missing.length, missing.length ? `ฐานข้อมูลยังขาด ${missing.length} ไฟล์: ${missing.join(', ')}` : 'ติดตั้งฐานข้อมูลครบแล้ว', 'รันไฟล์ที่ขาดตามลำดับชื่อใน SQL Editor หรือใช้ node scripts/db.mjs apply (ดู AGENTS.md)')
      const { external } = await auth.json()
      line(external?.anonymous_users === true, external?.anonymous_users ? 'เปิดให้เข้าแบบไม่สมัครสมาชิกแล้ว' : 'ยังไม่ได้เปิดให้เข้าแบบไม่สมัครสมาชิก', 'Supabase → Authentication → Sign In / Providers → เปิด Allow anonymous sign-ins')
      line(null, 'เพดานคนเข้าต่อชั่วโมง ตรวจจากตรงนี้ไม่ได้ ค่าเริ่มต้น 30 น้อยไปสำหรับงานเลี้ยง ตั้งเป็น 200 ที่ Authentication → Rate Limits (ดูค่าปัจจุบันด้วย node scripts/db.mjs status)')
    }
  } catch (e) { line(false, 'ติดต่อ Supabase ไม่ได้ ' + (e.cause?.code ?? e.name), 'ตรวจอินเทอร์เน็ต และดูว่าโปรเจกต์ใน Supabase ไม่ได้ถูกพักอยู่ (แพ็กเกจฟรีพักเองเมื่อไม่ใช้ 1 สัปดาห์)') }
}
if (env) {
  const yt = Boolean(value('YOUTUBE_API_KEY')), sk = Boolean(value('SUPABASE_SECRET_KEY'))
  line(yt && sk ? true : null, yt && sk ? 'ค้นใน YouTube: เปิด' : yt || sk ? `ค้นใน YouTube: ปิดอยู่ ยังขาด ${yt ? 'SUPABASE_SECRET_KEY' : 'YOUTUBE_API_KEY'}` : 'ค้นใน YouTube: ปิดอยู่ (ไม่ใส่ก็ได้ คลังเพลงกับการวางลิงก์ใช้ได้ปกติ)')
}

console.log(next ? `\nทำต่อ: ${next}` : '\nพร้อมแล้ว: npm run dev แล้วเปิด http://localhost:4800')
process.exitCode = next ? 1 : 0
