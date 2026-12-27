// Lets friends in from any network, through a Cloudflare Quick Tunnel: Cloudflare's own program (cloudflared) calls out
// from this computer and hands back a temporary https address. No account, nothing to open in the router.
// The address is new every time, and Cloudflare promises nothing about it staying up, so Wi-Fi always works beside it.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import dns from 'node:dns/promises'
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import https from 'node:https'
import path from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

/** One exact version, checked before it is ever run. To move to a newer one, change both lines (GitHub shows the sha256 beside each file). */
export const CLOUDFLARED = {
  url: 'https://github.com/cloudflare/cloudflared/releases/download/2026.12.2/cloudflared-windows-amd64.exe',
  sha256: '6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264',
}

/** Downloads a file and keeps it only if it is exactly the one expected. */
export async function fetchChecked({ url, sha256 }, to, progress = () => {}, signal) {
  const part = `${to}.part`
  mkdirSync(path.dirname(to), { recursive: true })
  try {
    const r = await fetch(url, { signal })
    if (!r.ok || !r.body) throw new Error(`download ${r.status}`)
    const all = Number(r.headers.get('content-length')) || 0, hash = createHash('sha256')
    let got = 0
    await pipeline(Readable.fromWeb(r.body), new Transform({ transform(c, _, next) { hash.update(c); got += c.length; if (all) progress(Math.floor((got / all) * 100)); next(null, c) } }), createWriteStream(part), { signal })
    if (hash.digest('hex') !== sha256) throw new Error('not the expected file')
    renameSync(part, to)
  } finally { rmSync(part, { force: true }) }
}

const installed = () => [
  process.env.KARAOKE_CLOUDFLARED,
  ...[process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean).map((d) => path.join(d, 'cloudflared', 'cloudflared.exe')),
].find((f) => f && existsSync(f))

const pause = (ms, signal) => new Promise((done, no) => {
  const stop = () => { clearTimeout(t); no(new Error('stopped')) }, t = setTimeout(() => { signal.removeEventListener('abort', stop); done() }, ms)
  if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true })
})

/** The servers that decide what a trycloudflare.com name means. They answer from the source; every other server remembers a "no such name" for a minute. */
async function source() {
  const names = await dns.resolveNs('trycloudflare.com').catch(() => [])
  return (await Promise.all(names.map((n) => dns.resolve4(n).catch(() => [])))).flat()
}
async function ask(server, host) {
  const r = new dns.Resolver({ timeout: 2500, tries: 1 }); r.setServers([server])
  return r.resolve4(host).then((a) => a[0], (e) => (e.code === 'ENOTFOUND' || e.code === 'ENODATA' ? null : undefined))      // undefined: this network does not let us ask it
}
const askWeb = (host, signal) => fetch(`https://cloudflare-dns.com/dns-query?name=${host}&type=A`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) })
  .then((r) => r.json()).then((a) => a.Answer?.find((x) => x.type === 1)?.data ?? null, () => null)
/** Opens the link without looking its name up, so nothing on this network learns the name before it works. */
const knock = (ip, host) => new Promise((done) => {
  const r = https.request({ host: ip, servername: host, path: '/local/info', headers: { host }, timeout: 5000 }, (a) => { a.resume(); done(a.statusCode === 200) })
  r.on('error', () => done(false)); r.on('timeout', () => r.destroy()); r.end()
})

/**
 * Waits until a new link can really be opened. The order was measured, not guessed: the name appears 2 to 11 seconds
 * after the tunnel connects, and whoever asks for it or opens it before that is told "no", and goes on being told so
 * for half a minute or more. So: leave it alone, then ask the source, and only then open it.
 */
async function usable(host, signal) {
  const servers = await source()
  let ip = null, deaf = 0
  await pause(8000, signal)
  for (let i = 0; !ip && i < 8; i++) {
    if (i) await pause(3000, signal)
    const open = servers.length && deaf < 2
    ip = open ? await ask(servers[i % servers.length], host) : await askWeb(host, signal)
    if (open && ip === undefined) deaf++
  }
  if (!ip) throw new Error('the name never came')
  for (let i = 0; i < 12; i++) { await pause(i ? 3000 : 1000, signal); if (await knock(ip, host)) return }
  throw new Error('the link does not open')
}

/**
 * Opens the door. `tell` hears { online: 'downloading' | 'starting' | 'on' | 'off' | 'failed', percent?, link?, why? }.
 * `why` is 'busy' when Cloudflare says this network has asked for too many links; asking again only makes that last longer.
 * Returns a function that closes it.
 */
export function goOnline({ port, dir, tell }) {
  const stop = new AbortController()
  let child = null, over = false
  const end = (state) => { if (over) return; over = true; stop.abort(); child?.kill(); tell(state) }

  /** One tunnel from start to a link that opens. If the program ends by itself after that, the door is closed. */
  async function tunnel(exe, blank) {
    const mine = child = spawn(exe, ['tunnel', '--no-autoupdate', '--config', blank, '--url', `http://127.0.0.1:${port}`], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    let said = ''
    const gone = new Promise((_, no) => { mine.on('error', no); mine.on('close', (code) => no(new Error(/status 429/.test(said) ? 'busy' : 'cloudflared stopped: ' + code))) })
    gone.catch((e) => { if (mine === child && !over) { console.error('[karaoke]', e.message); if (open) end({ online: 'failed' }) } })
    let open = false
    const link = await Promise.race([gone, new Promise((found, not) => {
      let url = null
      mine.stderr.on('data', (c) => {
        console.error(String(c).trimEnd())
        said = (said + c).slice(-20_000)
        url ??= said.match(/https:\/\/[a-z0-9]+(?:-[a-z0-9]+)+\.trycloudflare\.com/)?.[0] ?? null
        if (url && /Registered tunnel connection/.test(said)) found(url)
      })
      pause(30_000, stop.signal).then(() => not(new Error('no answer from Cloudflare')), not)
    })])
    await Promise.race([gone, usable(new URL(link).hostname, stop.signal)])
    open = true
    return link
  }

  void (async () => {
    let exe = installed()
    if (!exe) {
      exe = path.join(dir, 'cloudflared.exe')
      if (!existsSync(exe)) {
        tell({ online: 'downloading', percent: 0 })
        let last = 0
        await fetchChecked(CLOUDFLARED, exe, (percent) => { if (percent !== last) { last = percent; tell({ online: 'downloading', percent }) } }, stop.signal)
      }
    }
    if (over) return
    tell({ online: 'starting' })
    const blank = path.join(dir, 'cloudflared.yml')                        // someone's own tunnel settings on this computer must not be used, or disturbed
    writeFileSync(blank, '# left empty on purpose\n')
    for (let i = 1; ; i++) {                                               // now and then Cloudflare hands out a name that never works; the next one does
      try { const link = await tunnel(exe, blank); if (!over) tell({ online: 'on', link }); return } catch (e) {
        if (over) return
        console.error('[karaoke] online, try', i, e.message)
        const old = child; child = null; old?.kill()
        if (i === 3 || e.message === 'busy') throw e
        await pause(2000, stop.signal)
      }
    }
  })().catch((e) => { if (!over) console.error('[karaoke] online', e.message); end({ online: 'failed', why: e.message === 'busy' ? 'busy' : '' }) })

  return () => end({ online: 'off' })
}
