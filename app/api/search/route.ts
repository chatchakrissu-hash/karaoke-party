import { createClient } from '@supabase/supabase-js'
import { parseTitle } from '@/lib/title'
import { searchOn, youtubeApiKeys } from '@/lib/server'
import type { Pick } from '@/lib/pick'

export type SearchKind = 'karaoke' | 'song' | 'male' | 'female'

type Item = { id: { videoId: string }; snippet: { title: string; channelTitle: string } }
type TextNode = { simpleText?: string; runs?: { text?: string }[] }
type VideoRenderer = {
  videoId?: string
  title?: TextNode
  ownerText?: TextNode
  longBylineText?: TextNode
  lengthText?: TextNode
}
type InnertubeResponse = {
  contents?: {
    twoColumnSearchResultsRenderer?: {
      primaryContents?: {
        sectionListRenderer?: {
          contents?: {
            itemSectionRenderer?: {
              contents?: { videoRenderer?: VideoRenderer }[]
            }
          }[]
        }
      }
    }
  }
}

const VALID_ID = /^[A-Za-z0-9_-]{11}$/
const MEM_CACHE = new Map<string, { at: number; results: Pick[] }>()
const CACHE_TTL_MS = 30 * 60 * 1000
const CACHE_MAX = 300
const KARAOKE_RE = /คาราโอเกะ|karaoke|instrumental|backing track/i
const CHANNEL_BOOST_RE = /gmm karaoke|snan studio|kararock|kia midi|ais|oke online/i
const MALE_KEY_RE = /คีย์ผู้ชาย|คีย์ชาย|male\s*key|key\s*male/i
const FEMALE_KEY_RE = /คีย์ผู้หญิง|คีย์หญิง|female\s*key|key\s*female/i

const no = (error: string, status: number) => Response.json({ error }, { status })

function toKind(v: unknown): SearchKind {
  return v === 'song' || v === 'male' || v === 'female' ? v : 'karaoke'
}

function buildQuery(q: string, kind: SearchKind): string {
  if (kind === 'male') return `คาราโอเกะ ${q} คีย์ผู้ชาย`
  if (kind === 'female') return `คาราโอเกะ ${q} คีย์ผู้หญิง`
  if (kind === 'song') return q
  return /คาราโอเกะ|karaoke/i.test(q) ? q : `คาราโอเกะ ${q}`
}

function readText(node?: TextNode): string {
  if (!node) return ''
  if (node.simpleText) return node.simpleText
  return (node.runs ?? []).map((r) => r.text ?? '').join('')
}

function parseDuration(text: string): number {
  const parts = text.trim().split(':').map((p) => Number(p))
  if (!parts.length || parts.some((n) => !Number.isFinite(n) || n < 0)) return 0
  return parts.reduce((acc, n) => acc * 60 + n, 0)
}

function getMem(key: string): Pick[] | null {
  const hit = MEM_CACHE.get(key)
  if (!hit) return null
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    MEM_CACHE.delete(key)
    return null
  }
  return hit.results
}

function setMem(key: string, results: Pick[]) {
  if (MEM_CACHE.has(key)) MEM_CACHE.delete(key)
  MEM_CACHE.set(key, { at: Date.now(), results })
  if (MEM_CACHE.size > CACHE_MAX) {
    const oldest = MEM_CACHE.keys().next().value
    if (oldest !== undefined) MEM_CACHE.delete(oldest)
  }
}

function rankResults(items: { video: string; rawTitle: string; channel: string; idx: number }[], kind: SearchKind): Pick[] {
  if (kind === 'song') {
    const nonKaraoke = items.filter((it) => !/คาราโอเกะ|karaoke/i.test(it.rawTitle))
    const chosen = nonKaraoke.length > 0 ? nonKaraoke : items
    return chosen.slice(0, 20).map((it) => ({ video: it.video, ...parseTitle(it.rawTitle, it.channel) }))
  }
  const scored = items.map((it) => {
    let score = 0
    if (KARAOKE_RE.test(it.rawTitle)) score += 4
    if (CHANNEL_BOOST_RE.test(it.channel)) score += 2
    if (kind === 'male' && MALE_KEY_RE.test(it.rawTitle)) score += 5
    if (kind === 'female' && FEMALE_KEY_RE.test(it.rawTitle)) score += 5
    return { ...it, score }
  })
  scored.sort((a, b) => b.score - a.score || a.idx - b.idx)
  return scored.slice(0, 20).map((it) => ({ video: it.video, ...parseTitle(it.rawTitle, it.channel) }))
}

async function searchInnertube(q: string, kind: SearchKind): Promise<Pick[]> {
  const query = buildQuery(q, kind)
  const r = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    cache: 'no-store',
    signal: AbortSignal.timeout(9000),
    headers: {
      'content-type': 'application/json',
      'accept-language': 'th,en;q=0.9',
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20250101.00.00',
          hl: 'th',
          gl: 'TH',
        },
      },
      query,
    }),
  })
  if (!r.ok) {
    console.error('[karaoke] innertube search', r.status)
    return []
  }
  const json = (await r.json()) as InnertubeResponse
  const sections = json.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents ?? []
  const seen = new Set<string>()
  const collected: { video: string; rawTitle: string; channel: string; idx: number }[] = []
  let idx = 0
  for (const sec of sections) {
    for (const item of sec.itemSectionRenderer?.contents ?? []) {
      const vr = item.videoRenderer
      if (!vr?.videoId || !VALID_ID.test(vr.videoId) || seen.has(vr.videoId)) continue
      const dur = parseDuration(readText(vr.lengthText))
      if (dur > 0 && (dur < 45 || dur > 900)) continue
      const rawTitle = readText(vr.title).trim()
      if (!rawTitle) continue
      const channel = (readText(vr.ownerText) || readText(vr.longBylineText)).trim()
      seen.add(vr.videoId)
      collected.push({ video: vr.videoId, rawTitle, channel, idx: idx++ })
    }
  }
  return rankResults(collected, kind)
}

async function searchDataApi(q: string, kind: SearchKind): Promise<{ results?: Pick[]; quotaHit: boolean }> {
  const keys = youtubeApiKeys()
  if (!keys.length) return { quotaHit: false }
  const isSong = kind === 'song'
  const baseParams = {
    part: 'snippet', type: 'video', videoEmbeddable: 'true', videoSyndicated: 'true', maxResults: '20', regionCode: 'TH', relevanceLanguage: 'th',
    ...(isSong && { videoCategoryId: '10' }),
    q: isSong ? `${q} -คาราโอเกะ -karaoke` : buildQuery(q, kind),
  }
  let quotaHit = false
  for (const apiKey of keys) {
    const ask = new URL('https://www.googleapis.com/youtube/v3/search')
    ask.search = new URLSearchParams({ ...baseParams, key: apiKey }).toString()
    const r = await fetch(ask, { cache: 'no-store', signal: AbortSignal.timeout(9000) })
    if (!r.ok) {
      if (r.status === 403 || r.status === 429) {
        console.error('[karaoke] youtube search key quota/denied', r.status)
        quotaHit = true
        continue
      }
      console.error('[karaoke] youtube search', r.status)
      return { quotaHit }
    }
    const items = ((await r.json()) as { items?: Item[] }).items ?? []
    const mapped = items
      .filter((i) => VALID_ID.test(i.id?.videoId ?? ''))
      .map((i, idx) => ({ video: i.id.videoId, rawTitle: i.snippet.title, channel: i.snippet.channelTitle, idx }))
    return { results: rankResults(mapped, kind), quotaHit }
  }
  return { quotaHit }
}

/**
 * Searches YouTube via Innertube (no API key or 90/day cap) and falls back to YouTube Data API v3
 * if keys are configured. The database still checks room membership and caches answers.
 * `kind` chooses karaoke, male key, female key, or ordinary song with vocals.
 */
export async function POST(request: Request) {
  if (!searchOn()) return no('SEARCH_OFF', 503)
  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]
  if (!token) return no('NOT_IN_ROOM', 401)
  const body = (await request.json().catch(() => null)) as { room?: unknown; q?: unknown; kind?: unknown } | null
  const room = String(body?.room ?? ''), q = String(body?.q ?? '').trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 60)
  const kind = toKind(body?.kind)
  const kept = kind === 'karaoke' ? q : `${kind}|${q}`
  if (!/^[0-9a-f-]{36}$/.test(room) || q.length < 2) return no('SEARCH_FAILED', 400)

  const url = process.env.KARAOKE_BACKEND ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
  const options = { auth: { persistSession: false, autoRefreshToken: false } }
  const visitor = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '', { ...options, global: { headers: { Authorization: `Bearer ${token}` } } })
  const { data, error } = await visitor.rpc('begin_search', { p_room: room, p_q: kept })
  if (error) return /^(SEARCH_USER_LIMIT|SEARCH_DAY_LIMIT|NOT_IN_ROOM)$/.test(error.message) ? no(error.message, error.message === 'NOT_IN_ROOM' ? 403 : 429) : no('SEARCH_FAILED', 502)
  if (data?.results) return Response.json(data.results)

  const mem = getMem(kept)
  if (mem) return Response.json(mem)

  let results: Pick[] = []
  let quotaHit = false
  try {
    results = await searchInnertube(q, kind)
  } catch (e) {
    console.error('[karaoke] innertube search failed', e instanceof Error ? e.name : e)
  }
  if (!results.length) {
    try {
      const fb = await searchDataApi(q, kind)
      if (fb.results?.length) results = fb.results
      quotaHit = fb.quotaHit
    } catch {
      return no('SEARCH_FAILED', 502)
    }
  }
  if (!results.length && quotaHit) return no('SEARCH_DAY_LIMIT', 502)

  if (results.length) setMem(kept, results)
  if (process.env.SUPABASE_SECRET_KEY) {
    const saved = await createClient(url, process.env.SUPABASE_SECRET_KEY, options).rpc('save_search', { p_q: kept, p_results: results })
    if (saved.error) console.error('[karaoke] could not keep search results', saved.error.code)
  }
  return Response.json(results)
}
