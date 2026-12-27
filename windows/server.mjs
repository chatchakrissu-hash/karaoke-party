// The Windows program without its window: database, site and front door in one process.
// Karaoke.exe starts this and is the only one it talks to: every change of state is one line of JSON on stdout,
// and orders come in as lines on stdin (online, offline, address <ip>, key <YouTube key>, quit). When the window
// is gone, stdin ends and this stops too.
import dgram from 'node:dgram'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { setClock } from './clock.mjs'                                     // first: everything after it reads the corrected clock
import { createBackend } from '../scripts/local-backend.mjs'
import { goOnline } from './online.mjs'

const dir = path.resolve(process.env.KARAOKE_DATA ?? path.join(process.env.LOCALAPPDATA ?? os.homedir(), 'KaraokeParty'))
const site = path.join(import.meta.dirname, '..', 'site', 'server.js')
mkdirSync(dir, { recursive: true })
// Before it is open, a fault ends the program and the window says so. After that, one bad request must not end the party.
for (const e of ['uncaughtException', 'unhandledRejection']) process.on(e, (why) => { console.error('[karaoke]', why?.stack ?? why); if (!state.ready) process.exit(1) })

// ── what the program remembers ──
const file = path.join(dir, 'settings.json')
const settings = { secret: '', youtubeKey: '', address: '' }
try { Object.assign(settings, JSON.parse(readFileSync(file, 'utf8'))) } catch { /* the first time, or unreadable: start fresh */ }
const save = () => writeFileSync(file, JSON.stringify(settings, null, 2))
if (!/^[0-9a-f]{64}$/.test(settings.secret)) { settings.secret = randomBytes(32).toString('hex'); save() }

// ── the state the window shows ──
const state = { ready: false, port: 0, address: '', addresses: [], online: 'off', percent: 0, link: '', why: '', key: Boolean(settings.youtubeKey), clock: 0 }
const tell = (change = {}) => { Object.assign(state, change); process.stdout.write(JSON.stringify({ karaoke: state }) + '\n') }

// ── where phones on the same Wi-Fi find this computer ──
const VIRTUAL = /vpn|tun\b|tap\b|wsl|vethernet|virtual|vmware|hyper-v|docker|tailscale|zerotier|wireguard|hamachi|radmin/i
/** The address the way out goes through. Nothing is sent: choosing a destination is enough for Windows to choose the way. */
const wayOut = () => new Promise((done) => {
  const s = dgram.createSocket('udp4'), end = (a) => { try { s.close() } catch { /* closed already */ } done(a) }
  s.on('error', () => end(''))
  s.connect(53, '1.1.1.1', () => end(s.address().address))
})
async function look() {
  const main = await wayOut()
  const all = Object.entries(os.networkInterfaces()).flatMap(([name, list]) => list.filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map((a) => ({ name, ip: a.address })))
  const rank = (a) => (VIRTUAL.test(a.name) ? 2 : 0) + (a.ip === main ? 0 : 1)
  all.sort((a, b) => rank(a) - rank(b))
  const address = (all.find((a) => a.ip === settings.address) ?? all[0])?.ip ?? ''
  if (address !== state.address || JSON.stringify(all) !== JSON.stringify(state.addresses)) tell({ address, addresses: all })
}

// ── the front door: the backend answers its own addresses, the rest goes to the site ──
const free = async (from) => {
  for (let port = from; port < from + 10; port++) {
    // Windows lets two programs share a port number when one of them listens on 127.0.0.1 only. Knock first.
    const taken = await new Promise((done) => { const s = net.connect(port, '127.0.0.1'); s.on('connect', () => { s.destroy(); done(true) }); s.on('error', () => done(false)) })
    if (!taken) return port
  }
  throw new Error('no free port')
}
const inside = await new Promise((done) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)) }) })
const agent = new http.Agent({ keepAlive: true, maxSockets: 100 })

async function openBackend() {
  const at = path.join(dir, 'rooms'), options = { secret: settings.secret, dir: at }
  try { return await createBackend(options) } catch (e) {
    if (!existsSync(at)) throw e
    // Cut off in the middle of writing, or written by another version. The party matters more than old rooms: put them aside.
    console.error('[karaoke] rooms could not be opened', e.message)
    renameSync(at, `${at}-broken-${Date.now()}`)
    return createBackend(options)
  }
}

const clock = setClock()
const backend = await openBackend()
state.clock = await clock
setInterval(() => { void setClock().then((clock) => { if (clock !== state.clock) tell({ clock }) }) }, 30 * 60_000).unref()

const server = http.createServer((req, res) => {
  if (req.url === '/local/info') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    const online = state.online === 'on'
    return res.end(JSON.stringify({ address: online ? state.link : state.address && `http://${state.address}:${state.port}`, online }))
  }
  if (backend.handle(req, res)) return
  const ask = http.request({ host: '127.0.0.1', port: inside, method: req.method, path: req.url, headers: req.headers, agent }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res) })
  ask.on('error', (e) => { console.error('[karaoke] site', e.message); if (!res.headersSent) res.writeHead(502); res.end() })
  res.on('close', () => ask.destroy())
  req.pipe(ask)
})
server.on('upgrade', (req, socket, head) => { socket.on('error', () => socket.destroy()); if (!backend.upgrade(req, socket, head)) socket.destroy() })
server.on('clientError', (_, socket) => socket.destroy())
const port = await free(Number(process.env.KARAOKE_PORT) || 4800)
await new Promise((ok, no) => { server.on('error', no); server.listen(port, ok) })

Object.assign(process.env, {
  NODE_ENV: 'production', PORT: String(inside), HOSTNAME: '127.0.0.1', NEXT_TELEMETRY_DISABLED: '1',
  KARAOKE_BACKEND: `http://127.0.0.1:${port}`, SUPABASE_SECRET_KEY: backend.service, YOUTUBE_API_KEY: settings.youtubeKey,
})
await import(`file:///${site.replaceAll('\\', '/')}`)
for (let i = 0; ; i++) {
  const up = await new Promise((done) => http.get({ host: '127.0.0.1', port: inside, path: '/offline.html' }, (r) => { r.resume(); done(r.statusCode === 200) }).on('error', () => done(false)))
  if (up) break
  if (i > 300) throw new Error('the site did not start')
  await new Promise((r) => setTimeout(r, 100))
}
await look()
setInterval(() => { void look() }, 5000).unref()
tell({ ready: true, port })

// ── orders from the window ──
let offline = null, leaving = false
async function quit() {
  if (leaving) return
  leaving = true
  offline?.()
  setTimeout(() => process.exit(0), 4000).unref()                          // a phone that will not let go must not keep the program open
  server.closeAllConnections(); server.close()
  await backend.close().catch((e) => console.error('[karaoke] close', e.message))
  process.exit(0)
}
const orders = {
  online: () => { if (!['off', 'failed'].includes(state.online)) return; offline = goOnline({ port, dir, tell: (s) => tell({ percent: 0, link: '', why: '', ...s }) }) },
  offline: () => { offline?.(); offline = null; tell({ online: 'off', link: '', percent: 0, why: '' }) },
  address: (ip) => { settings.address = ip; save(); void look() },
  key: (k) => { settings.youtubeKey = k; process.env.YOUTUBE_API_KEY = k; save(); tell({ key: Boolean(k) }) },
  quit,
}
createInterface({ input: process.stdin }).on('line', (line) => { const [, name, rest] = line.trim().match(/^(\w+)\s*(.*)$/) ?? []; if (Object.hasOwn(orders, name)) void orders[name](rest) }).on('close', quit)
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, quit)
