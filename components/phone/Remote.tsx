'use client'
import { useContext, useEffect, useRef, useState, type RefObject } from 'react'
import { Maximize2, Minimize2, Pause, Play, Plus, RotateCcw, RotateCw, SkipBack, SkipForward, Smartphone, Tv } from 'lucide-react'
import { copy } from '@/lib/copy'
import { clipTime, counting, singers, type Clock, type Room, type Song } from '@/lib/useRoom'
import { Thumb } from '@/components/ui/bits'
import { Beside } from '@/components/ui/sheet'
import type { Act, Page } from './Phone'

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
type Run = (fn: string, args: Record<string, unknown>) => Promise<boolean>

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

/**
 * The TV's remote control in its own frame. The same one opens from the song at the top and sits first
 * in the "more" menu. Only for those who may use it: the owner always, the singer while singing.
 */
export function Remote({ room, me, act, clock, go, close, named = true, swap, own }: { room: Room; me: string; act: Act; clock: RefObject<Clock>; go: (p: Page) => void; close: () => void; named?: boolean; swap?: () => void; own?: () => void }) {
  const beside = useContext(Beside)
  const [busy, setBusy] = useState(false)
  const song = room.current, waiting = room.queue.length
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
      {room.tv && (
        <div className="pills">
          <button disabled={busy} onClick={() => run('set_wide', { p_wide: !room.wide })}>{room.wide ? <Minimize2 className="i" aria-hidden /> : <Maximize2 className="i" aria-hidden />}{room.wide ? copy.ctl.small : copy.ctl.wide}</button>
          {room.owner === me && swap && <button onClick={swap}><Tv className="i" aria-hidden />{beside ? copy.own.stop : copy.more.swapTv}</button>}
        </div>
      )}
      {!room.tv && !waiting && own && <div className="pills"><button onClick={own}><Smartphone className="i" aria-hidden />{copy.own.use}</button></div>}
    </section>
  )
}
