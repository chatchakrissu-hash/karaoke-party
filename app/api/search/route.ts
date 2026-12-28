import { createClient } from '@supabase/supabase-js'
import { parseTitle } from '@/lib/title'
import { searchOn, youtubeApiKeys } from '@/lib/server'
import type { Pick } from '@/lib/pick'

type Item = { id: { videoId: string }; snippet: { title: string; channelTitle: string } }

const no = (error: string, status: number) => Response.json({ error }, { status })

/**
 * Searches YouTube. The whole project gets 100 searches a day, so the database decides first:
 * a cached answer is free, otherwise one search comes out of this person's and today's budget.
 * `kind` is what to look for: karaoke clips, or ordinary songs with the singer still in them.
 */
export async function POST(request: Request) {
  if (!searchOn()) return no('SEARCH_OFF', 503)
  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]
  if (!token) return no('NOT_IN_ROOM', 401)
  const body = (await request.json().catch(() => null)) as { room?: unknown; q?: unknown; kind?: unknown } | null
  const room = String(body?.room ?? ''), q = String(body?.q ?? '').trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 60)
  const song = body?.kind === 'song', kept = song ? `music|${q}` : q            // the two answers are remembered apart
  if (!/^[0-9a-f-]{36}$/.test(room) || q.length < 2) return no('SEARCH_FAILED', 400)

  const url = process.env.KARAOKE_BACKEND ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''      // the first one: the Windows program, whose database is in the same process
  const options = { auth: { persistSession: false, autoRefreshToken: false } }
  const visitor = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '', { ...options, global: { headers: { Authorization: `Bearer ${token}` } } })
  const { data, error } = await visitor.rpc('begin_search', { p_room: room, p_q: kept })
  if (error) return /^(SEARCH_USER_LIMIT|SEARCH_DAY_LIMIT|NOT_IN_ROOM)$/.test(error.message) ? no(error.message, error.message === 'NOT_IN_ROOM' ? 403 : 429) : no('SEARCH_FAILED', 502)
  if (data?.results) return Response.json(data.results)

  const keys = youtubeApiKeys()
  const baseParams = {
    part: 'snippet', type: 'video', videoEmbeddable: 'true', videoSyndicated: 'true', maxResults: '20', regionCode: 'TH', relevanceLanguage: 'th',
    ...(song && { videoCategoryId: '10' }),                 // Music: without it news, lessons and reactions crowd out the song
    q: song ? `${q} -คาราโอเกะ -karaoke` : /คาราโอเกะ|karaoke/i.test(q) ? q : `คาราโอเกะ ${q}`,
  }
  let results: Pick[] | undefined
  let quotaHit = false
  try {
    for (const apiKey of keys) {
      const ask = new URL('https://www.googleapis.com/youtube/v3/search')
      ask.search = new URLSearchParams({ ...baseParams, key: apiKey }).toString()
      const r = await fetch(ask, { cache: 'no-store', signal: AbortSignal.timeout(9000) })
      if (!r.ok) {
        if (r.status === 403 || r.status === 429) {
          console.error('[karaoke] youtube search key quota/denied', r.status)   // the reason, never the address: it carries the key
          quotaHit = true
          continue
        }
        console.error('[karaoke] youtube search', r.status)   // the reason, never the address: it carries the key
        return no('SEARCH_FAILED', 502)
      }
      results = ((await r.json()) as { items: Item[] }).items.filter((i) => !song || !/คาราโอเกะ|karaoke/i.test(i.snippet.title)).map((i) => ({ video: i.id.videoId, ...parseTitle(i.snippet.title, i.snippet.channelTitle) }))
      break
    }
  } catch {
    return no('SEARCH_FAILED', 502)
  }
  if (!results) return no(quotaHit ? 'SEARCH_DAY_LIMIT' : 'SEARCH_FAILED', 502)
  const saved = await createClient(url, process.env.SUPABASE_SECRET_KEY ?? '', options).rpc('save_search', { p_q: kept, p_results: results })
  if (saved.error) console.error('[karaoke] could not keep search results', saved.error.code)
  return Response.json(results)
}
