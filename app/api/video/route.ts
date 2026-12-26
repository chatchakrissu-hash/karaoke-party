import { parseTitle } from '@/lib/title'
import type { Pick } from '@/lib/pick'

/** Checks a pasted clip before it can enter the queue: does it exist, and may it play on other sites? */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('id') ?? ''
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return Response.json({ error: 'VIDEO_NOT_FOUND' }, { status: 400 })
  let r: Response
  try {
    r = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`, { next: { revalidate: 86_400 }, signal: AbortSignal.timeout(8000) })
  } catch {
    return Response.json({ error: 'OFFLINE' }, { status: 502 })
  }
  // YouTube answers 401 or 403 when the owner has switched embedding off
  if (r.status === 401 || r.status === 403) return Response.json({ error: 'VIDEO_BLOCKED' }, { status: 422 })
  if (!r.ok) return Response.json({ error: 'VIDEO_NOT_FOUND' }, { status: 404 })
  const { title, author_name } = (await r.json()) as { title: string; author_name: string }
  const pick: Pick = { video: id, ...parseTitle(title, author_name) }
  return Response.json(pick, { headers: { 'cache-control': 'public, max-age=3600, s-maxage=86400' } })
}
