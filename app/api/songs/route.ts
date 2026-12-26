import catalog from '@/data/songs.json'
import type { Pick } from '@/lib/pick'

const flat = (s: string) => s.toLowerCase().replace(/[\s.\-_]+/g, '')
const songs = catalog.map((s) => ({ ...s, t: flat(s.title), all: flat(s.title + s.artist) }))

/**
 * Our own song list. Searching it costs nothing, so phones ask here on every keystroke.
 * Before anything is typed it shows the songs sorted by hand, not thousands from the first letter on.
 */
export function GET(request: Request) {
  const p = new URL(request.url).searchParams
  const q = (p.get('q') ?? '').slice(0, 60), words = q.split(/\s+/).map(flat).filter(Boolean), whole = flat(q)
  const genre = p.get('g') ?? ''
  const rank = (t: string) => (t === whole ? 0 : t.startsWith(whole) ? 1 : t.includes(whole) ? 2 : 3)
  const found: Pick[] = songs
    .filter((s) => (genre ? s.genre === genre : words.length || s.genre) && words.every((w) => s.all.includes(w)))
    .sort((a, b) => (words.length ? rank(a.t) - rank(b.t) : 0))
    .slice(0, 80)
    .map((s) => ({ video: s.id, title: s.title, artist: s.artist, lead: s.lead }))
  return Response.json(found, { headers: { 'cache-control': 'public, max-age=300, s-maxage=3600' } })
}
