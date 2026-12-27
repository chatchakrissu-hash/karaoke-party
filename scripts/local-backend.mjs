// A stand-in for Supabase on this computer: for trying the app, for the browser tests, and inside the Windows program.
// It runs the real migrations in Postgres (local-db.mjs) and speaks enough of Supabase's sign-in, RPC and Realtime
// protocols for the real supabase-js client.
//
//   npm run local      this backend and the site together, at http://localhost:4800. Nothing is kept when it stops.
//
// The Windows program can be reached from the whole internet, so a pass is signed and nobody can write their own.
import http from 'node:http'
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { WebSocketServer } from 'ws'
import { openDb, rpc, mayListen } from './local-db.mjs'

const DAY = 86_400, BIGGEST = 256 * 1024, MOST_SOCKETS = 400
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y) }
const parse = (text) => { try { return JSON.parse(text) } catch { return null } }

/**
 * `secret` signs the passes: keep it and people stay who they are after a restart. `service` is the key that may do
 * anything; only the site's own server gets it. `open`: pages from another address may call too (the site runs on
 * another port under `npm run local`).
 */
export async function createBackend({ dir, secret = randomBytes(32).toString('hex'), service = randomBytes(24).toString('hex'), open = false } = {}) {
  const db = await openDb({ dir })
  if (process.env.LOCAL_MAX_ROOMS) await db.query('update private.settings set max_rooms = $1', [Number(process.env.LOCAL_MAX_ROOMS)])
  const sockets = new Set()

  // ── who is calling ──
  const seal = (text) => createHmac('sha256', secret).update(text).digest('base64url')
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const session = (sub) => {
    const now = Math.floor(Date.now() / 1000)
    const pass = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role: 'authenticated', aud: 'authenticated', exp: now + DAY, iat: now, is_anonymous: true })}`
    return {
      access_token: `${pass}.${seal(pass)}`, token_type: 'bearer', expires_in: DAY, expires_at: now + DAY, refresh_token: `${sub}.${seal('renew ' + sub)}`,
      user: { id: sub, aud: 'authenticated', role: 'authenticated', is_anonymous: true, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
    }
  }
  const who = (pass) => {
    const [head, body, mark] = String(pass).split('.')
    if (!mark || !same(mark, seal(`${head}.${body}`))) return null
    const said = parse(Buffer.from(body, 'base64url').toString())
    return said?.exp > Date.now() / 1000 ? said.sub : null
  }
  const renew = (old) => { const [sub, mark] = String(old).split('.'); return mark && same(mark, seal('renew ' + sub)) ? session(sub) : null }

  /** Hands every message the database "sent" to the browsers listening to that topic. One round at a time, or a cheer would arrive twice. */
  let round = Promise.resolve()
  const deliver = () => (round = round.then(async () => {
    const { rows } = await db.query('with sent as (delete from realtime.messages returning id, topic, event, payload) select * from sent order by id')
    for (const m of rows) for (const s of sockets) for (const [topic, join] of s.topics) {
      if (topic === `realtime:${m.topic}`) s.push(join, null, topic, 'broadcast', { type: 'broadcast', event: m.event, payload: m.payload })
    }
  }).catch((e) => console.error('[karaoke] deliver', e.message)))

  /** Answers a request that belongs to the backend. False: it is for the site. */
  function handle(req, res) {
    const pathname = req.url.split('?')[0]                                 // not new URL(): an address like "//" makes it throw
    if (!/^\/(auth|rest|realtime)\/v1\//.test(pathname)) return false
    const reply = (status, body) => {
      if (res.headersSent) return
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...(open && { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }) })
      res.end(body === undefined ? '' : JSON.stringify(body))
    }
    void answer(req, pathname, reply).catch((e) => { console.error('[karaoke] backend', e.message); reply(500, { code: 'XX000', message: 'failed' }) })
    return true
  }

  async function answer(req, pathname, reply) {
    if (req.method === 'OPTIONS') return reply(204)
    const parts = []; let size = 0
    for await (const c of req) { if ((size += c.length) > BIGGEST) return reply(413, { message: 'too big' }); parts.push(c) }
    const body = size ? parse(Buffer.concat(parts).toString()) : {}
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400, { message: 'not JSON' })
    const bearer = req.headers.authorization?.replace('Bearer ', '') ?? '', uid = who(bearer)
    if (pathname === '/auth/v1/signup') return reply(200, session(randomUUID()))
    if (pathname === '/auth/v1/token') { const s = renew(body.refresh_token); return s ? reply(200, s) : reply(400, { code: 'refresh_token_not_found', message: 'Invalid Refresh Token' }) }
    if (pathname === '/auth/v1/user') return uid ? reply(200, session(uid).user) : reply(401, { message: 'not signed in' })
    const fn = pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1], all = same(bearer, service)
    if (!fn) return reply(404, { message: 'not here' })
    if (!all && !uid && bearer !== 'local-public') return reply(401, { code: 'PGRST301', message: 'JWT not accepted' })
    try {
      const out = await rpc(db, uid, fn, body, all ? 'service_role' : undefined)
      await deliver()
      reply(200, out)
    } catch (e) { reply(e.code === '42501' ? 403 : e.code === 'PGRST202' ? 404 : 400, { code: e.code ?? 'XX000', message: e.message }) }
  }

  // ── Realtime ──
  const live = new WebSocketServer({ noServer: true, maxPayload: BIGGEST })
  live.on('connection', (ws, req) => {
    const v2 = new URL(req.url, 'http://x').searchParams.get('vsn')?.startsWith('2')
    const s = {
      ws, topics: new Map(), here: true,
      push: (join_ref, ref, topic, event, payload) => ws.send(JSON.stringify(v2 ? [join_ref, ref, topic, event, payload] : { join_ref, ref, topic, event, payload })),
    }
    sockets.add(s)
    ws.on('close', () => sockets.delete(s))
    ws.on('error', () => ws.terminate())
    ws.on('pong', () => { s.here = true })
    ws.on('message', async (raw) => {
      const m = parse(raw)
      if (!m || (v2 && !Array.isArray(m))) return
      const [join, ref, topic, event, payload] = v2 ? m : [m.join_ref, m.ref, m.topic, m.event, m.payload]
      const reply = (status, response = {}) => s.push(join, ref, topic, 'phx_reply', { status, response })
      if (event === 'phx_join') {
        const ok = payload?.config?.private && await mayListen(db, who(payload.access_token), String(topic).replace('realtime:', '')).catch(() => false)
        if (!ok) return reply('error', { reason: 'Unauthorized' })
        s.topics.set(topic, join); return reply('ok', { postgres_changes: [] })
      }
      if (event === 'phx_leave') s.topics.delete(topic)
      if (event === 'heartbeat' || event === 'phx_leave') reply('ok')
    })
  })
  // A phone that walked away says nothing. Without this, its connection would be written to all night.
  const roll = setInterval(() => { for (const s of sockets) { if (!s.here) { s.ws.terminate(); continue } s.here = false; s.ws.ping() } }, 40_000)
  roll.unref()

  /** Takes over a websocket that belongs to the backend. False: it does not. */
  function upgrade(req, socket, head) {
    if (req.url.split('?')[0] !== '/realtime/v1/websocket' || sockets.size >= MOST_SOCKETS) return false
    live.handleUpgrade(req, socket, head, (ws) => live.emit('connection', ws, req))
    return true
  }
  return { db, service, handle, upgrade, close: async () => { clearInterval(roll); for (const s of sockets) s.ws.terminate(); await round; await db.close() } }
}

export async function startBackend(port = 4801) {
  const backend = await createBackend({ open: true })
  const server = http.createServer((req, res) => { if (!backend.handle(req, res)) { res.writeHead(404); res.end() } })
  server.on('upgrade', (req, socket, head) => { if (!backend.upgrade(req, socket, head)) socket.destroy() })
  await new Promise((r) => server.listen(port, '127.0.0.1', r))
  return { db: backend.db, service: backend.service, url: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); return backend.close() } }
}

/** What the site needs to know to talk to this backend. */
export const localEnv = ({ url, service }) => ({ NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'local-public', SUPABASE_SECRET_KEY: service, YOUTUBE_API_KEY: '' })
