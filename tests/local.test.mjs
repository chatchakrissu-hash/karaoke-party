// The Windows program puts its own database on the internet when its owner asks for it, so what stands in for Supabase
// there has to refuse what Supabase would refuse, and must not fall over.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import WebSocket from 'ws'
import { createBackend } from '../scripts/local-backend.mjs'
import { fetchChecked } from '../windows/online.mjs'
import { askTime, setClock } from '../windows/clock.mjs'

const tmp = mkdtempSync(path.join(tmpdir(), 'karaoke-local-ห้อง-'))              // a Thai user name is part of the path on many computers
after(() => rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }))

const listen = (handler) => new Promise((done) => { const s = http.createServer(handler).listen(0, '127.0.0.1', () => done({ s, at: `http://127.0.0.1:${s.address().port}`, port: s.address().port })) })
async function serve(options) {
  const backend = await createBackend(options), { s, at, port } = await listen((req, res) => { if (!backend.handle(req, res)) { res.writeHead(404); res.end('site') } })
  s.on('upgrade', (req, socket, head) => { if (!backend.upgrade(req, socket, head)) socket.destroy() })
  const post = async (where, body, pass) => { const r = await fetch(at + where, { method: 'POST', headers: { 'content-type': 'application/json', ...(pass && { authorization: 'Bearer ' + pass }) }, body: typeof body === 'string' ? body : JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) } }
  return { backend, at, port, post, call: (fn, body, pass) => post('/rest/v1/rpc/' + fn, body, pass), visit: async () => (await post('/auth/v1/signup', {})).body, close: async () => { s.closeAllConnections(); s.close(); await backend.close() } }
}
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')

test('nobody can write their own pass, renew someone else, or act as the server', async () => {
  const k = await serve()
  try {
    const owner = await k.visit(), { body: code } = await k.call('open_room', { p_name: 'โอ๋', p_key: null }, owner.access_token)
    assert.match(code, /^[A-HJKMNP-Z2-9]{6}$/)
    const room = (await k.call('peek_room', { p_code: code }, owner.access_token)).body.id, id = owner.user.id, exp = Math.floor(Date.now() / 1000) + 999
    const [head, body, mark] = owner.access_token.split('.')
    const forged = [`${b64({ alg: 'none' })}.${b64({ sub: id, exp })}.`, `${b64({ alg: 'none' })}.${b64({ sub: id, exp })}.local`, `${head}.${b64({ sub: id, exp })}.${mark}`, `${head}.${body}.`, `${head}.${body}`, `${head}.${body}.${'A'.repeat(mark.length)}`, 'local-secret', '', 'undefined']
    for (const f of forged) assert.equal((await k.call('close_room', { p_room: room }, f)).status, 401, f.slice(-20))
    for (const refresh_token of [id, `${id}.`, `${id}.${mark}`, 'stale', null]) assert.equal((await k.post('/auth/v1/token', { refresh_token })).status, 400)
    assert.equal((await k.post('/auth/v1/token', { refresh_token: owner.refresh_token })).body.user.id, id)
    assert.notEqual((await k.call('close_room', { p_room: room }, 'local-public')).status, 200)        // the key every page has opens nothing by itself
    assert.equal((await k.call('save_search', { p_q: 'x', p_results: [] }, owner.access_token)).status, 403)
    assert.equal((await k.call('save_search', { p_q: 'x', p_results: [] }, k.backend.service)).status, 200)
    assert.equal((await k.call('room_state', { p_room: room }, owner.access_token)).body.scene, 'lobby')
  } finally { await k.close() }
})

test('a pass runs out, and one computer does not accept the passes of another', async () => {
  const a = await serve(), b = await serve(), real = Date.now
  try {
    const { access_token } = await a.visit()
    assert.equal((await b.call('my_rooms', {}, access_token)).status, 401)
    assert.equal((await a.call('my_rooms', {}, access_token)).status, 200)
    Date.now = () => real() + 25 * 3600_000
    assert.equal((await a.call('my_rooms', {}, access_token)).status, 401)
  } finally { Date.now = real; await a.close(); await b.close() }
})

test('names in a request can only be names: nothing of it is run as SQL', async () => {
  const k = await serve()
  try {
    const { access_token } = await k.visit()
    for (const key of ['p_name => null); reset role; drop table private.rooms; --', 'p_name"', 'P', '', '1a']) assert.equal((await k.call('open_room', { [key]: 'x' }, access_token)).status, 404, key)
    assert.equal((await k.backend.db.query(`select to_regclass('private.rooms') is not null as there`)).rows[0].there, true)
    assert.equal((await k.call('no_such_thing', {}, access_token)).status, 400)
  } finally { await k.close() }
})

test('rubbish does not stop the party', async () => {
  const k = await serve()
  try {
    const { access_token } = await k.visit()
    for (const body of ['{', '[]', '"x"', 'null', '1']) assert.equal((await k.call('my_rooms', body, access_token)).status, 400, body)
    assert.equal((await k.call('my_rooms', JSON.stringify({ a: 'x'.repeat(300_000) }), access_token).catch(() => ({ status: 413 }))).status, 413)
    for (const line of ['GET // HTTP/1.1', 'GET /rest/v1/%zz HTTP/1.1', 'GET http:// HTTP/1.1', 'POST /auth/v1/token?%%% HTTP/1.1', 'nonsense']) await new Promise((done) => { const s = net.connect(k.port, '127.0.0.1', () => s.end(line + '\r\nHost: x\r\nConnection: close\r\n\r\n')); s.on('close', done); s.on('error', done); s.resume() })
    await new Promise((done) => { const w = new WebSocket(`ws://127.0.0.1:${k.port}/elsewhere`); w.on('error', done); w.on('open', () => done(assert.fail('opened'))) })
    const ws = new WebSocket(`ws://127.0.0.1:${k.port}/realtime/v1/websocket?vsn=2.0.0`), heard = []
    ws.on('message', (m) => heard.push(JSON.parse(m)))
    await new Promise((r) => ws.on('open', r))
    for (const m of ['{', 'null', '5', '[]', '{}', '["1","1","room:x","phx_join",{}]', '["1","1",{},"phx_join",{"config":{"private":true},"access_token":7}]', '["1","9","phoenix","heartbeat",{}]']) ws.send(m)
    while (!heard.some((m) => m[1] === '9')) await new Promise((r) => setTimeout(r, 20))
    assert.ok(heard.filter((m) => m[1] === '1').every((m) => m[4].status === 'error'))
    ws.close()
    assert.equal((await k.call('my_rooms', {}, access_token)).status, 200)
  } finally { await k.close() }
})

test('only people in the room hear it, each message once, even when many things happen together', async () => {
  const k = await serve()
  try {
    const owner = await k.visit(), stranger = await k.visit(), { body: code } = await k.call('open_room', { p_name: 'โอ๋', p_key: null }, owner.access_token), room = (await k.call('peek_room', { p_code: code }, owner.access_token)).body.id
    const hear = async (pass) => {
      const ws = new WebSocket(`ws://127.0.0.1:${k.port}/realtime/v1/websocket?vsn=2.0.0`), got = [], topic = `realtime:room:${room}`
      await new Promise((r) => ws.on('open', r))
      const joined = new Promise((r) => ws.on('message', (m) => { const [, , , event, p] = JSON.parse(m); if (event === 'phx_reply') r(p.status); else got.push(p) }))
      ws.send(JSON.stringify(['1', '1', topic, 'phx_join', { config: { private: true }, access_token: pass }]))
      return { ws, got, status: await joined }
    }
    const mine = await hear(owner.access_token), theirs = await hear(stranger.access_token)
    assert.equal(mine.status, 'ok'); assert.equal(theirs.status, 'error')
    const friends = await Promise.all(Array.from({ length: 8 }, () => k.visit()))
    const joined = await Promise.all(friends.map((f, i) => k.call('join_room', { p_code: code, p_name: 'เพื่อน' + i }, f.access_token)))
    assert.ok(joined.every((j) => j.status === 200))
    await new Promise((r) => setTimeout(r, 300))
    const all = mine.got.map((m) => JSON.stringify(m))
    assert.ok(all.length >= 8, `${all.length} messages for 8 arrivals`); assert.equal(new Set(all).size, all.length, 'a message came twice'); assert.equal(theirs.got.length, 0)
    mine.ws.close(); theirs.ws.close()
  } finally { await k.close() }
})

test('closing and opening the program keeps the room and everyone in it', async () => {
  const dir = path.join(tmp, 'rooms'), secret = randomBytes(32).toString('hex')
  let k = await serve({ dir, secret }), owner, code
  try { owner = await k.visit(); code = (await k.call('open_room', { p_name: 'โอ๋', p_key: null }, owner.access_token)).body } finally { await k.close() }
  k = await serve({ dir, secret })                                         // the migrations must not run a second time
  try {
    const seen = (await k.call('peek_room', { p_code: code }, owner.access_token)).body
    assert.equal(seen.mine, true); assert.equal(seen.code, code)
  } finally { await k.close() }
})

test('the Cloudflare program is kept only if it is exactly the expected file', async () => {
  const body = randomBytes(300_000), right = createHash('sha256').update(body).digest('hex'), to = path.join(tmp, 'bin', 'cloudflared.exe'), seen = []
  const { s, at } = await listen((req, res) => { if (req.url === '/gone') { res.writeHead(404); return res.end() } res.writeHead(200, { 'content-length': body.length }); res.end(body) })
  try {
    await assert.rejects(fetchChecked({ url: at + '/x', sha256: right.replace(/^./, (c) => (c === '0' ? '1' : '0')) }, to), /not the expected/)
    await assert.rejects(fetchChecked({ url: at + '/gone', sha256: right }, to), /404/)
    assert.ok(!existsSync(to) && !existsSync(to + '.part'))
    await fetchChecked({ url: at + '/x', sha256: right }, to, (n) => seen.push(n))
    assert.ok(existsSync(to) && !existsSync(to + '.part')); assert.equal(seen.at(-1), 100)
  } finally { s.close() }
})

test('a computer with the wrong clock takes the time from the internet; a nearly right one keeps its own', async () => {
  let off = 0
  const { s, at } = await listen((_, res) => { res.sendDate = false; res.writeHead(204, { date: new Date(real() + off).toUTCString() }); res.end() }), real = () => performance.timeOrigin + performance.now()
  try {
    assert.equal(await setClock([at]), 0)
    off = 3 * 365 * 864e5
    assert.ok(Math.abs((await setClock([at])) - off) < 1500); assert.ok(Math.abs(Date.now() - real() - off) < 1500)
    off = 0; assert.equal(await setClock([at]), 0)
    off = -7 * 3600_000; await setClock([at]); assert.ok(Math.abs(Date.now() - real() - off) < 1500)
    assert.equal(await askTime(['http://127.0.0.1:9']), null)
    await setClock(['http://127.0.0.1:9']); assert.ok(Math.abs(Date.now() - real() - off) < 1500)       // no internet for a moment: the correction stays
  } finally { off = 0; await setClock([at]); s.close() }
})
