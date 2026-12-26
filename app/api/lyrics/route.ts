import { parseLrc, type Sheet } from '@/lib/lyrics'

type Found = { trackName: string; duration: number; syncedLyrics: string | null }
const flat = (s: string) => s.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[\s.\-_]+/g, '')

async function ask(q: string, again = true): Promise<Found[]> {
  const r = await fetch('https://lrclib.net/api/search?q=' + encodeURIComponent(q), {
    headers: { 'user-agent': 'karaoke-room/1.0' }, next: { revalidate: 604_800 }, signal: AbortSignal.timeout(9000),
  })
  if ((r.status === 429 || r.status === 503) && again) {                 // asked too often: wait as long as it says, once
    await new Promise((done) => setTimeout(done, Math.min(3, Number(r.headers.get('retry-after')) || 2) * 1000))
    return ask(q, false)
  }
  if (!r.ok) throw new Error('lrclib ' + r.status)
  return ((await r.json()) as Found[]).filter((x) => x.syncedLyrics)
}

/**
 * Timed lyrics from LRCLIB, a free community service. Every phone in a room asks for the same
 * song at the same moment, so the answer is cached at the edge and LRCLIB is asked once.
 */
export async function GET(request: Request) {
  const p = new URL(request.url).searchParams
  const title = (p.get('t') ?? '').trim().slice(0, 120), artist = (p.get('a') ?? '').trim().slice(0, 120)
  if (!title) return Response.json([])
  try {
    let found = artist ? await ask(`${title} ${artist}`) : []
    const loose = !found.length
    if (loose) found = (await ask(title)).filter((f) => flat(f.trackName) === flat(title))
    const seen = new Set<number>()
    const sheets: Sheet[] = []
    for (const f of found) {
      const dur = Math.round(f.duration)
      if (seen.has(dur) || sheets.length === 6) continue
      const lines = parseLrc(f.syncedLyrics ?? '')
      if (lines.length > 3) { seen.add(dur); sheets.push({ dur, lines, ...(loose && { loose }) }) }
    }
    return Response.json(sheets, { headers: { 'cache-control': 'public, max-age=3600, s-maxage=604800' } })
  } catch {
    return Response.json({ error: 'OFFLINE' }, { status: 502, headers: { 'cache-control': 'no-store' } })
  }
}
