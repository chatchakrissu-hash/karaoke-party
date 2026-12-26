// A stand-in for Supabase on this computer, for trying the app and for the browser tests.
// It runs the real migration in a throwaway Postgres and speaks enough of Supabase's sign-in,
// RPC and Realtime protocols for the real supabase-js client. Nothing is kept when it stops.
//
//   npm run local      this backend and the site together, at http://localhost:4800
import http from 'node:http'
import { randomUUID } from 'node:crypto'
import { WebSocketServer } from 'ws'
import { openDb, rpc, mayListen } from '../tests/support/db.mjs'

export async function startBackend(port = 4801) {
  const db = await openDb()
  if (process.env.LOCAL_MAX_ROOMS) await db.query('update private.settings set max_rooms = $1', [Number(process.env.LOCAL_MAX_ROOMS)])
  const sockets = new Set()
  let last = 0

  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const session = (sub) => {
    const now = Math.floor(Date.now() / 1000)
    return {
      access_token: `${b64({ alg: 'none' })}.${b64({ sub, role: 'authenticated', aud: 'authenticated', exp: now + 86_400, iat: now, is_anonymous: true })}.local`,
      token_type: 'bearer', expires_in: 86_400, expires_at: now + 86_400, refresh_token: sub,
      user: { id: sub, aud: 'authenticated', role: 'authenticated', is_anonymous: true, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
    }
  }
  const who = (token) => { try { return JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url')).sub } catch { return null } }

  /** Hands every message the database "sent" to the browsers listening to that topic. */
  const deliver = async () => {
    const { rows } = await db.query('select id, topic, event, payload from realtime.messages where id > $1 order by id', [last])
    for (const m of rows) {
      last = Math.max(last, Number(m.id))
      for (const s of sockets) for (const [topic, join] of s.topics) {
        if (topic === `realtime:${m.topic}`) s.push(join, null, topic, 'broadcast', { type: 'broadcast', event: m.event, payload: m.payload })
      }
    }
  }

  const server = http.createServer(async (req, res) => {
    const reply = (status, body) => { res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }); res.end(body === undefined ? '' : JSON.stringify(body)) }
    if (req.method === 'OPTIONS') return reply(204)
    let text = ''; for await (const c of req) text += c
    const url = new URL(req.url, 'http://x'), body = text ? JSON.parse(text) : {}
    const bearer = req.headers.authorization?.replace('Bearer ', '')
    if (url.pathname === '/auth/v1/signup') return reply(200, session(randomUUID()))
    if (url.pathname === '/auth/v1/token') return /^[0-9a-f-]{36}$/.test(body.refresh_token) ? reply(200, session(body.refresh_token)) : reply(400, { code: 'refresh_token_not_found', message: 'Invalid Refresh Token' })
    if (url.pathname === '/auth/v1/user') return reply(200, session(who(bearer)).user)
    const fn = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1]
    if (!fn) return reply(404, { message: 'not here' })
    if (bearer !== 'local-secret' && bearer !== 'local-public' && !bearer?.endsWith('.local')) return reply(401, { code: 'PGRST301', message: 'JWT not accepted' })
    try {
      const secret = bearer === 'local-secret'
      const out = await rpc(db, secret ? null : who(bearer), fn, body, secret ? 'service_role' : undefined)
      await deliver()
      reply(200, out)
    } catch (e) { reply(e.code === '42501' ? 403 : 400, { code: e.code ?? 'XX000', message: e.message }) }
  })

  new WebSocketServer({ server, path: '/realtime/v1/websocket' }).on('connection', (ws, req) => {
    const v2 = new URL(req.url, 'http://x').searchParams.get('vsn')?.startsWith('2')
    const s = {
      topics: new Map(),
      push: (join_ref, ref, topic, event, payload) => ws.send(JSON.stringify(v2 ? [join_ref, ref, topic, event, payload] : { join_ref, ref, topic, event, payload })),
    }
    sockets.add(s)
    ws.on('close', () => sockets.delete(s))
    ws.on('message', async (raw) => {
      const m = JSON.parse(raw), [join, ref, topic, event, payload] = v2 ? m : [m.join_ref, m.ref, m.topic, m.event, m.payload]
      const answer = (status, response = {}) => s.push(join, ref, topic, 'phx_reply', { status, response })
      if (event === 'phx_join') {
        const ok = payload?.config?.private && await mayListen(db, who(payload.access_token), topic.replace('realtime:', ''))
        if (!ok) return answer('error', { reason: 'Unauthorized' })
        s.topics.set(topic, join); return answer('ok', { postgres_changes: [] })
      }
      if (event === 'phx_leave') s.topics.delete(topic)
      if (event === 'heartbeat' || event === 'phx_leave') answer('ok')
    })
  })

  await new Promise((r) => server.listen(port, '127.0.0.1', r))
  return { db, url: `http://127.0.0.1:${port}`, close: () => { server.closeAllConnections(); server.close(); return db.close() } }
}

/** What the site needs to know to talk to this backend. */
export const localEnv = (url) => ({ NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'local-public', SUPABASE_SECRET_KEY: 'local-secret', YOUTUBE_API_KEY: '' })
