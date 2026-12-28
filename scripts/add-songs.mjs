// Adds clips to data/songs.json. Every clip is checked with YouTube first: one that is gone, or that
// its owner does not allow on other sites, is left out, so it can never reach the queue.
//
//   node scripts/add-songs.mjs ลูกทุ่ง <id> <id> …                         add clips under a genre
//   node --env-file=.env.local scripts/add-songs.mjs --channel            add the whole GMM Karaoke channel
//
// --channel needs YOUTUBE_API_KEY and costs 2 units per 50 clips out of 10,000 a day. It does not
// touch the 100 searches a day. YouTube asks that stored details be refreshed every 30 days: run it again.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { parseTitle, GMM } from '../lib/title.ts'

const file = new URL('../data/songs.json', import.meta.url)
const songs = new Map((existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []).map((s) => [s.id, s]))
const before = songs.size
/** A clip already listed keeps its genre and any hand-corrected title. */
const add = (id, raw, channel, genre) => { if (!songs.has(id)) songs.set(id, { id, ...parseTitle(raw, channel), genre }) }
const same = (s) => (s.title + '|' + s.artist).toLowerCase().replace(/[\s.]+/g, '')

const ytKeys = (process.env.YOUTUBE_API_KEY ?? '').split(',').map((k) => k.trim()).filter(Boolean)
async function youtube(what, params) {
  let lastErr = ''
  for (const key of ytKeys) {
    const u = new URL('https://www.googleapis.com/youtube/v3/' + what)
    u.search = new URLSearchParams({ ...params, key })
    const r = await fetch(u, { signal: AbortSignal.timeout(20_000) }), b = await r.json()
    if (r.ok) return b
    lastErr = `${b.error?.errors?.[0]?.reason ?? r.status} - ${String(b.error?.message).replace(/<[^>]*>/g, '')}`
    if (r.status === 403 || r.status === 429) continue
    break
  }
  console.error('YouTube:', lastErr)
  process.exit(1)
}
const minutes = (iso) => { const m = iso.match(/^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/) ?? []; return (m[1] ?? 0) * 1440 + (m[2] ?? 0) * 60 + Number(m[3] ?? 0) + (m[4] ?? 0) / 60 }

const args = process.argv.slice(2)
if (args[0] === '--channel') {
  if (!ytKeys.length) { console.error('YOUTUBE_API_KEY is empty. Run: node --env-file=.env.local scripts/add-songs.mjs --channel'); process.exit(1) }
  for (const s of songs.values()) if (!s.genre) songs.delete(s.id)              // clips we sorted by hand stay, the rest are read afresh
  const left = { 'another upload of the same song': 0, 'not a single karaoke song': 0, 'not allowed on other sites': 0, 'blocked in Thailand': 0, 'too short or too long': 0 }
  const checks = []
  let page = '', seen = 0
  do {
    const list = await youtube('playlistItems', { part: 'snippet', maxResults: '50', playlistId: 'UUHmKRqvKPYVx23RJ8uF6AtA', ...(page && { pageToken: page }) })
    seen += list.items.length
    // medleys and "three rounds" loops make poor turns
    const single = list.items.filter(({ snippet: s }) => /^\s*คาราโอเกะ/.test(s.title) && !/รอบ|รวม|medley|เมดเล่ย์|long\s*play|non\s*stop|มีเสียงร้อง/i.test(s.title))
    left['not a single karaoke song'] += list.items.length - single.length
    if (single.length) checks.push(youtube('videos', { part: 'status,contentDetails', maxResults: '50', id: single.map((i) => i.snippet.resourceId.videoId).join(',') }).then(({ items }) => ({ single, items })))
    page = list.nextPageToken ?? ''
  } while (page)
  const known = new Set([...songs.values()].map(same))
  for (const { single, items } of await Promise.all(checks)) {
    const facts = new Map(items.map((v) => [v.id, v]))
    for (const { snippet: s } of single) {
      const id = s.resourceId.videoId, v = facts.get(id), where = v?.contentDetails.regionRestriction, long = v && minutes(v.contentDetails.duration)
      const why = !v?.status.embeddable || v.status.privacyStatus !== 'public' ? 'not allowed on other sites'
        : where?.blocked?.includes('TH') || (where?.allowed && !where.allowed.includes('TH')) ? 'blocked in Thailand'
        : long < 1.5 || long > 12 ? 'too short or too long' : ''
      if (why) { left[why]++; songs.delete(id); continue }
      if (songs.has(id)) continue
      const song = parseTitle(s.title, GMM)
      if (known.has(same(song))) { left['another upload of the same song']++; continue }     // newest upload first, so the newest is kept
      known.add(same(song)); add(id, s.title, GMM, '')
    }
  }
  console.log(seen, 'clips on the channel; left out:', left)
} else {
  const [genre, ...ids] = args
  const found = await Promise.all(ids.map(async (id) => {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`)
    return r.ok ? { id, ...(await r.json()) } : { id, bad: r.status }
  }))
  for (const f of found) f.bad ? console.log('left out', f.id, f.bad) : add(f.id, f.title, f.author_name, genre)
}
const out = [...songs.values()].sort((a, b) => a.title.localeCompare(b.title, 'th') || a.artist.localeCompare(b.artist, 'th') || (a.id < b.id ? -1 : 1))
writeFileSync(file, '[\n' + out.map((s) => '  ' + JSON.stringify(s)).join(',\n') + '\n]\n')
console.log(`${before} -> ${out.length} songs`)
