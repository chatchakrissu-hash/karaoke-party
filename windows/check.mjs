// node windows/check.mjs <folder of the program>     tries the program for real, without its window
//
// It opens, answers on this computer and on the network, goes online through Cloudflare (downloading Cloudflare's program
// if this computer has none), lets a visitor make a room through the new link, and closes without leaving anything behind.
// Not for running again and again: Cloudflare gives one network only so many links, then answers 429 for a good while.
import { spawn } from 'node:child_process'
import { mkdtempSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'

const app = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, '..', 'dist', 'windows', 'app')), data = mkdtempSync(path.join(tmpdir(), 'karaoke-ตรวจ-'))
const from = Date.now(), say = (...a) => console.log(((Date.now() - from) / 1000).toFixed(1).padStart(6), ...a), wait = (ms) => new Promise((r) => setTimeout(r, ms))
let state = {}, log = '', wrong = 0
const check = (what, ok) => { say(ok ? 'ok  ' : 'BAD ', what); if (!ok) wrong++ }
const p = spawn(path.join(app, 'node.exe'), [path.join(app, 'windows', 'server.mjs')], { cwd: app, env: { ...process.env, KARAOKE_DATA: data }, stdio: ['pipe', 'pipe', 'pipe'] })
p.stderr.on('data', (c) => { log += c })
createInterface({ input: p.stdout }).on('line', (l) => { if (!l.startsWith('{"karaoke"')) return; const was = state.online; state = JSON.parse(l).karaoke; if (state.online !== was) say('     ', 'online:', state.online, state.why ?? '') })
const until = async (done, ms) => { const t = Date.now(); while (!done() && p.exitCode === null && Date.now() - t < ms) await wait(100); return done() }
const visit = async (at) => {
  const post = (where, body, pass) => fetch(at + where, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (pass ?? 'local-public') }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) }).then((r) => r.json())
  const { access_token } = await post('/auth/v1/signup', {}), code = await post('/rest/v1/rpc/open_room', { p_name: 'ตรวจ', p_key: null }, access_token), room = await post('/rest/v1/rpc/peek_room', { p_code: code }, access_token)
  await post('/rest/v1/rpc/close_room', { p_room: room.id }, access_token)
  return /^[A-HJKMNP-Z2-9]{6}$/.test(code) && (await fetch(at + '/r/' + code)).status === 200
}
try {
  check('opens', await until(() => state.ready, 60_000))
  check('a room on this computer', await visit(`http://127.0.0.1:${state.port}`))
  check('a room over the network, ' + (state.address || 'no address'), Boolean(state.address) && await visit(`http://${state.address}:${state.port}`))
  p.stdin.write('online\n'); await until(() => state.online !== 'off', 5000)
  await until(() => ['on', 'failed'].includes(state.online), 240_000)
  if (state.why === 'busy') say('skip', 'Cloudflare says this network has asked too often. Try again later')
  else {
    check('a link from Cloudflare', state.online === 'on')
    if (state.online === 'on') check('a room through the link', await visit(state.link))
    say('     ', 'Cloudflare\'s program was', existsSync(path.join(data, 'cloudflared.exe')) ? 'downloaded and checked' : 'already on this computer')
  }
  p.stdin.write('offline\n'); check('closed to the internet', await until(() => state.online === 'off', 5000))
} catch (e) { check(e.message, false) }
p.stdin.write('quit\n')
check('ends by itself', await Promise.race([new Promise((r) => p.on('exit', (code) => r(code === 0))), wait(10_000).then(() => { p.kill(); return false })]))
if (wrong) console.log(log.split('\n').filter((l) => /\[karaoke\]|ERR|status/.test(l)).join('\n'))
await wait(500); rmSync(data, { recursive: true, force: true, maxRetries: 5 })
process.exit(wrong ? 1 : 0)
