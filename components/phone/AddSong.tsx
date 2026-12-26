'use client'
import { useEffect, useState, type FormEvent } from 'react'
import { MicVocal, Music, Search } from 'lucide-react'
import { toast } from 'sonner'
import { call, token } from '@/lib/backend'
import { copy } from '@/lib/copy'
import { problem } from '@/lib/problems'
import { videoId } from '@/lib/title'
import type { Pick } from '@/lib/pick'
import type { Room } from '@/lib/useRoom'
import { Sheet } from '@/components/ui/sheet'
import { Thumb } from '@/components/ui/bits'

async function get<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init).catch(() => { throw problem({ message: 'OFFLINE' }) })
  const body = (await r.json().catch(() => ({}))) as T & { error?: string }
  if (!r.ok) throw problem({ message: body.error ?? 'UNKNOWN' })
  return body
}

export function AddSong({ room, me, searchOn }: { room: Room; me: string; searchOn: boolean }) {
  const [q, setQ] = useState('')
  const [genre, setGenre] = useState<string>(copy.add.genres[0])
  const [list, setList] = useState<Pick[] | null>(null)
  const [error, setError] = useState('')
  const [again, setAgain] = useState(0)
  const [kind, setKind] = useState<'karaoke' | 'song'>('karaoke')          // our own list has only karaoke; ordinary songs come from YouTube
  const [tube, setTube] = useState<{ q: string; list: Pick[] | null } | null>(null)
  const [pick, setPick] = useState<Pick | null>(null)
  const [paste, setPaste] = useState(false)
  const words = q.trim()

  useEffect(() => {
    let stale = false
    const t = setTimeout(async () => {
      try {
        const got = await get<Pick[]>(`/api/songs?${new URLSearchParams({ q: words, g: genre === copy.add.genres[0] ? '' : genre })}`)
        if (!stale) { setList(got); setError('') }
      } catch (e) { if (!stale) setError(problem(e).message) }
    }, words ? 180 : 0)
    return () => { stale = true; clearTimeout(t) }
  }, [words, genre, again])
  useEffect(() => { setTube(null) }, [words, kind])

  const key = `${kind} ${words}`
  const youtube = async () => {
    setTube({ q: key, list: null })
    try {
      const got = await get<Pick[]>('/api/search', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${await token('phone')}` }, body: JSON.stringify({ room: room.id, q: words, kind }) })
      setTube((t) => (t?.q === key ? { q: key, list: got } : t))
    } catch (e) { setTube((t) => (t?.q === key ? null : t)); toast.error(problem(e).message) }
  }

  const row = (s: Pick) => {
    const taken = room.queue.find((x) => x.video === s.video)
    return (
      <li className="row" key={s.video}>
        <Thumb video={s.video} />
        <div className="g"><b>{s.title}</b><span>{s.artist}</span>{taken && <span className="badge">{copy.add.bookedBy(taken.by === me ? copy.add.you : taken.names[0] ?? '')}</span>}</div>
        <button className="sm" aria-label={copy.add.bookLabel(s.title)} onClick={() => setPick(s)}>{copy.add.book}</button>
      </li>
    )
  }

  const link = <button className="btn alt my-2" onClick={() => setPaste(true)}>{copy.add.paste}</button>
  return (
    <div className="page">
      <h1>{copy.nav.add}</h1>
      <div className="find"><Search className="i" aria-hidden /><input className="in" type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && kind === 'song' && words.length > 1 && !tube) void youtube() }} placeholder={copy.add.find} aria-label={copy.add.findLabel} maxLength={60} /></div>
      {searchOn && (
        <div className="order" role="group" aria-label={copy.add.kind}>
          {(['karaoke', 'song'] as const).map((k) => <button key={k} aria-pressed={k === kind} onClick={() => setKind(k)}>{k === 'song' ? <Music aria-hidden /> : <MicVocal aria-hidden />}{copy.add.kinds[k]}</button>)}
        </div>
      )}
      {kind === 'song' ? <p className="sub">{copy.add.songNote}</p> : <div className="chips">{copy.add.genres.map((g) => <button key={g} aria-pressed={g === genre} onClick={() => setGenre(g)}>{g}</button>)}</div>}
      {kind === 'karaoke' && link}

      {kind === 'song' ? words.length < 2 && <div className="empty short"><b>{copy.add.songEmpty}</b>{copy.add.songEmptyLine}</div>
        : error ? <div className="empty" role="status"><b>{error}</b><button className="btn" onClick={() => { setError(''); setAgain(again + 1) }}>{copy.gone.retry}</button></div>
        : !list ? <ul aria-busy="true">{[0, 1, 2, 3].map((i) => <li className="row skeleton" key={i}><span className="th" /><div className="g"><b /><span /></div></li>)}</ul>
        : <ul data-testid="songs">{list.map(row)}</ul>}
      {kind === 'karaoke' && list?.length === 0 && !error && !tube && <div className="empty short"><b>{copy.add.none}</b>{copy.add.noneLine}</div>}

      {searchOn && words.length > 1 && !tube && <button className={`btn mt-4 ${kind === 'song' ? '' : 'alt'}`} onClick={youtube}>{copy.add.youtube(words)}</button>}
      {tube && <><h2 className="sub mt-5" role="status">{tube.list ? (tube.list.length ? copy.add.fromYoutube : copy.add.youtubeNone) : copy.add.youtubeBusy}</h2><ul data-testid="youtube">{tube.list?.map(row)}</ul></>}

      {kind === 'song' && link}

      {paste && <PasteSheet close={() => setPaste(false)} use={(p) => { setPaste(false); setPick(p) }} />}
      {pick && <BookSheet pick={pick} room={room} me={me} close={() => setPick(null)} />}
    </div>
  )
}

function PasteSheet({ close, use }: { close: () => void; use: (p: Pick) => void }) {
  const [link, setLink] = useState('')
  const [found, setFound] = useState<Pick | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (found) return found.title.trim() ? use({ ...found, title: found.title.trim() }) : undefined
    const id = videoId(link)
    if (!id) return setError(problem({ message: 'VIDEO_NOT_FOUND' }).message)
    setBusy(true); setError('')
    try { setFound(await get<Pick>(`/api/video?id=${id}`)) } catch (x) { setError(problem(x).message) }
    setBusy(false)
  }
  return (
    <Sheet title={copy.add.pasteTitle} onClose={close}>
      <form onSubmit={submit} noValidate>
        <label htmlFor="link">{copy.add.pasteLabel}</label>
        <input id="link" className="in" inputMode="url" value={link} onChange={(e) => { setLink(e.target.value); setFound(null); setError('') }} placeholder="https://youtu.be/…" aria-describedby="linkErr" aria-invalid={Boolean(error)} />
        <p className="err" id="linkErr" role="alert">{error}</p>
        {found && <><label htmlFor="songTitle">{copy.add.songTitle}</label><input id="songTitle" className="in" value={found.title} maxLength={120} onChange={(e) => setFound({ ...found, title: e.target.value })} /><p className="sub mb-3">{copy.add.songHint}</p></>}
        <button className="btn" disabled={busy || !link.trim()}>{busy ? copy.add.pasteCheck : copy.add.pasteUse}</button>
      </form>
    </Sheet>
  )
}

function BookSheet({ pick, room, me, close }: { pick: Pick; room: Room; me: string; close: () => void }) {
  const [partner, setPartner] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const book = async () => {
    setBusy(true)
    try {
      const id = await call<number>('phone', 'book_song', { p_room: room.id, p_video: pick.video, p_title: pick.title, p_artist: pick.artist, p_partner: partner, p_lead: pick.lead })
      const { queue } = await call<Room>('phone', 'room_state', { p_room: room.id })
      toast(copy.add.booked(queue.findIndex((s) => s.id === id) + 1)); close()
    } catch (e) { toast.error(problem(e).message); setBusy(false) }
  }
  return (
    <Sheet title={pick.title} line={pick.artist} onClose={close}>
      <p className="mt-3.5 font-semibold" id="who">{copy.add.who}</p>
      <div className="pick" role="group" aria-labelledby="who">
        <button aria-pressed={partner === null} onClick={() => setPartner(null)}>{copy.add.alone}</button>
        {room.members.filter((m) => m.id !== me).map((m) => <button key={m.id} aria-pressed={partner === m.id} onClick={() => setPartner(m.id)}>{m.name}</button>)}
      </div>
      <button className="btn" onClick={book} disabled={busy}>{busy ? copy.add.booking : copy.add.confirm}</button>
    </Sheet>
  )
}
