'use client'
import { useContext, useEffect, useRef, useState, type RefObject } from 'react'
import { LoaderCircle, Maximize2, Minimize2, Pause, Play, Plus, Repeat2, RotateCcw, RotateCw, SkipBack, SkipForward, Smartphone, Tv } from 'lucide-react'
import { toast } from 'sonner'
import { token } from '@/lib/backend'
import { copy } from '@/lib/copy'
import { problem } from '@/lib/problems'
import type { Pick } from '@/lib/pick'
import { clipTime, counting, singers, type Clock, type Room, type Song } from '@/lib/useRoom'
import { Thumb } from '@/components/ui/bits'
import { Beside } from '@/components/ui/sheet'
import type { Act, Page } from './Phone'

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
type Run = (fn: string, args: Record<string, unknown>) => Promise<boolean>
type Variant = 'karaoke' | 'male' | 'female' | 'song'

/** Where the song is, and the five keys under it. */
function Player({ room, song, run, busy, clock, close }: { room: Room; song: Song; run: Run; busy: boolean; clock: RefObject<Clock>; close: () => void }) {
  const [time, setTime] = useState({ pos: 0, dur: 0 })
  const [drag, setDrag] = useState<number | null>(null)          // under the finger, not sent yet
  const bar = useRef<HTMLInputElement>(null)
  const held = counting(room), on = room.scene === 'sing' && !busy && !held, id = song.id

  useEffect(() => {
    const look = () => { const c = clock.current; setTime({ dur: c.dur, pos: Math.max(0, Math.min(clipTime(c), c.dur || Infinity)) }) }
    look()
    const t = setInterval(look, 250)
    return () => clearInterval(t)
  }, [clock])

  const seek = async (to: number) => { setDrag(to); await run('seek', { p_song: id, p_pos: Math.round(to) }); setTimeout(() => setDrag(null), 400) }
  const latest = useRef(seek)
  useEffect(() => { latest.current = seek })
  // the browser's own "change" comes once, when the finger lets go; React's onChange comes at every step on the way
  useEffect(() => {
    const el = bar.current, let_go = () => { if (el) void latest.current(Number(el.value)) }
    el?.addEventListener('change', let_go)
    return () => el?.removeEventListener('change', let_go)
  }, [])

  const at = drag ?? time.pos, end = Math.max(1, Math.round(time.dur))
  return (
    <>
      <input ref={bar} type="range" className="seek" min={0} max={end} step={1} value={Math.round(at)} disabled={!on || !time.dur} onChange={(e) => setDrag(Number(e.target.value))}
        aria-label={copy.ctl.place} aria-valuetext={copy.ctl.placeAt(mmss(at), mmss(time.dur))} style={{ '--p': `${(at / end) * 100}%` } as React.CSSProperties} />
      <p className="times" aria-hidden><span>{mmss(at)}</span><span>{mmss(time.dur)}</span></p>
      <div className="keys">
        <button disabled={!on} onClick={() => run('control', { p_song: id, p_action: 'restart' })}><SkipBack className="i" aria-hidden />{copy.ctl.again}</button>
        <button disabled={!on} onClick={() => seek(Math.max(0, at - 10))}><RotateCcw className="i" aria-hidden />{copy.ctl.back}</button>
        <button className="main" disabled={!on} onClick={() => run('control', { p_song: id, p_action: room.paused ? 'play' : 'pause' })}><span>{room.paused ? <Play className="i" aria-hidden /> : <Pause className="i" aria-hidden />}</span>{room.paused ? copy.ctl.play : copy.ctl.pause}</button>
        <button disabled={!on} onClick={() => seek(at + 10)}><RotateCw className="i" aria-hidden />{copy.ctl.ahead}</button>
        <button disabled={busy || held} onClick={async () => { if (await run('next_song', { p_after: id })) close() }}><SkipForward className="i" aria-hidden />{copy.ctl.next}</button>
      </div>
    </>
  )
}

function VersionSwitcher({ room, song, run, busy, done }: { room: Room; song: Song; run: Run; busy: boolean; done: () => void }) {
  const [picked, setPicked] = useState<Variant | null>(null)
  const [loading, setLoading] = useState(false)
  const [results, setResults] = useState<Pick[] | null>(null)
  const reqSeq = useRef(0)

  const find = async (kind: Variant) => {
    const seq = ++reqSeq.current
    setPicked(kind); setLoading(true); setResults(null)
    try {
      const r = await fetch('/api/search', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${await token('phone')}` },
        body: JSON.stringify({ room: room.id, q: song.title, kind }),
      }).catch(() => { throw problem({ message: 'OFFLINE' }) })
      const body = (await r.json().catch(() => ({}))) as Pick[] & { error?: string }
      if (!r.ok) throw problem({ message: body.error ?? 'UNKNOWN' })
      if (seq === reqSeq.current) setResults(body.filter((p) => p.video !== song.video).slice(0, 5))
    } catch (e) {
      if (seq === reqSeq.current) { setPicked(null); toast.error(problem(e).message) }
    } finally {
      if (seq === reqSeq.current) setLoading(false)
    }
  }

  const swap = async (p: Pick) => {
    if (await run('swap_song', { p_song: song.id, p_video: p.video, p_title: p.title, p_artist: p.artist, p_lead: p.lead })) {
      toast(copy.ctl.switched)
      done()
    }
  }

  return (
    <div className="versions" role="region" aria-label={copy.ctl.switchVersion}>
      <div className="version-tabs">
        {(['karaoke', 'male', 'female', 'song'] as const).map((k) => (
          <button key={k} disabled={busy} aria-pressed={picked === k} onClick={() => void find(k)}>
            {copy.ctl.switchKinds[k]}
          </button>
        ))}
      </div>
      {loading && <p className="version-msg" role="status"><LoaderCircle className="i animate-spin inline mr-1.5 align-middle" aria-hidden />{copy.ctl.switching}</p>}
      {!loading && results && (results.length > 0 ? (
        <div className="version-list">
          {results.map((p) => (
            <button key={p.video} disabled={busy} onClick={() => void swap(p)}>
              <Thumb video={p.video} />
              <div><b>{p.title}</b><span>{p.artist}</span></div>
            </button>
          ))}
        </div>
      ) : (
        <p className="version-msg" role="status">{copy.ctl.switchNone}</p>
      ))}
    </div>
  )
}

/**
 * The TV's remote control in its own frame. The same one opens from the song at the top and sits first
 * in the "more" menu. Only for those who may use it: the owner always, the singer while singing.
 */
export function Remote({ room, me, act, clock, go, close, named = true, swap, own }: { room: Room; me: string; act: Act; clock: RefObject<Clock>; go: (p: Page) => void; close: () => void; named?: boolean; swap?: () => void; own?: () => void }) {
  const beside = useContext(Beside)
  const [busy, setBusy] = useState(false)
  const [switching, setSwitching] = useState(false)
  const song = room.current, waiting = room.queue.length
  const canSwitch = Boolean(song && room.scene === 'sing' && !counting(room))
  useEffect(() => { setSwitching(false) }, [song?.id])
  const run: Run = async (fn, args) => { setBusy(true); const ok = await act(fn, { p_room: room.id, ...args }); setBusy(false); return ok }
  return (
    <section className="remote" aria-label={copy.ctl.title}>
      {song ? (
        <>
          {named && <div className="which"><Thumb video={song.video} /><div><b>{song.title}</b><span>{singers(song)}</span></div></div>}
          <Player room={room} song={song} run={run} busy={busy} clock={clock} close={close} />
        </>
      ) : (
        <>
          <div className="which"><div><b>{copy.ctl.title}</b><span>{waiting ? copy.ctl.waiting(waiting) : copy.ctl.nothing}</span></div></div>
          {waiting > 0
            ? room.tv
              ? <button className="btn" disabled={busy} onClick={async () => { if (await run('next_song', { p_after: null })) close() }}><Play className="i" aria-hidden />{room.listen ? copy.tv.startListen : copy.tv.start}</button>
              : own && <button className="btn" onClick={own}><Smartphone className="i" aria-hidden />{copy.own.use}</button>
            : <button className="btn" onClick={() => { close(); go('add') }}><Plus className="i" aria-hidden />{copy.nav.add}</button>}
        </>
      )}
      {(room.tv || canSwitch) && (
        <div className="pills">
          {canSwitch && (
            <button disabled={busy} aria-expanded={switching} onClick={() => setSwitching((v) => !v)}>
              <Repeat2 className="i" aria-hidden />{switching ? copy.ctl.switchClose : copy.ctl.switchVersion}
            </button>
          )}
          {room.tv && <button disabled={busy} onClick={() => run('set_wide', { p_wide: !room.wide })}>{room.wide ? <Minimize2 className="i" aria-hidden /> : <Maximize2 className="i" aria-hidden />}{room.wide ? copy.ctl.small : copy.ctl.wide}</button>}
          {room.tv && room.owner === me && swap && <button onClick={swap}><Tv className="i" aria-hidden />{beside ? copy.own.stop : copy.more.swapTv}</button>}
        </div>
      )}
      {switching && song && canSwitch && <VersionSwitcher room={room} song={song} run={run} busy={busy} done={() => setSwitching(false)} />}
      {!room.tv && !waiting && own && <div className="pills"><button onClick={own}><Smartphone className="i" aria-hidden />{copy.own.use}</button></div>}
    </section>
  )
}
