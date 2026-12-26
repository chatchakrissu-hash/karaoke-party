'use client'
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { copy } from '@/lib/copy'
import { BUFFERING, PAUSED, Player, PLAYING } from '@/lib/player'
import { clipTime, singers, type Clock, type Room, type Song } from '@/lib/useRoom'

/** The screen says how long the clip is once it really plays. Until then it is still loading, and the phones wait for it. */
const begun = (c: Clock) => c.dur > 0

/**
 * The clip on everybody's own phone, in step with the room's screen. It only follows: nothing here pauses or skips
 * the room, and no message is sent. Silent until asked, or every phone in the room would echo the singer.
 * For those who chose to see it, it is there, hidden and empty, from the moment they enter: a phone needs seconds to fetch YouTube's player.
 */
export function Watch({ room, song, clock, sound, show }: { room: Room; song: Song | null; clock: RefObject<Clock>; sound: boolean; show: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const player = useRef<Player | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)               // it tries again by itself; the button only saves the wait
  const [refused, setRefused] = useState<number | null>(null)
  const [stuck, setStuck] = useState(false)
  const on = room.scene === 'sing' && show, paused = room.paused, songId = song?.id ?? null, video = song?.video
  const now = useRef({ on, paused, sound, songId })
  useEffect(() => { now.current = { on, paused, sound, songId } })

  useEffect(() => {
    if (!host.current) return
    const p = new Player(host.current, {
      ended() {}, halted() {}, playing: () => setStuck(false), refused: () => setRefused(now.current.songId),
      offline: () => { setFailed(true); setReady(false) }, ready: () => { setFailed(false); setReady(true) },
    }, true)
    player.current = p
    return () => { p.destroy(); player.current = null; setReady(false) }
  }, [attempt])
  useEffect(() => { player.current?.sound(sound) }, [sound, attempt])
  useEffect(() => {
    if (on && video) player.current?.load(video, begun(clock.current) ? clipTime(clock.current) : 0, now.current.paused || !begun(clock.current)); else player.current?.stop()
    setStuck(false)
  }, [on, songId, video, clock, attempt])
  useEffect(() => { if (on) { if (paused || !begun(clock.current)) player.current?.pause(); else player.current?.play() } }, [on, paused, songId, clock, attempt])

  const again = () => { setFailed(false); setAttempt((n) => n + 1) }

  // ── keeping step ── a little off: run slightly faster or slower, which nobody notices without sound. Far off: jump, but
  // not again and again, because every jump makes the phone load for a moment
  const idle = useRef(0), jumped = useRef(0)
  const follow = useCallback(() => {
    const p = player.current, n = now.current
    if (!p?.ready || !n.on || n.paused || document.hidden) { idle.current = 0; return }
    if (!begun(clock.current)) { idle.current = 0; if (p.state === PLAYING) p.pause(); return }
    const running = p.state === PLAYING
    idle.current = running || p.state === BUFFERING ? 0 : idle.current + 1
    if (p.state === PAUSED || (p.state < 0 && idle.current < 8)) p.play()      // held until the screen began, a finger on the clip, or another app: the room goes on
    if (idle.current === 8) setStuck(true)                    // four seconds of nothing: this phone wants a tap on the clip first
    if (!running) return
    const want = clipTime(clock.current), off = p.time - want, far = Math.abs(off)
    if (want > p.length - 2) return
    if (far > (n.sound ? 1 : 2.5)) { if (Date.now() - jumped.current > 4000) { jumped.current = Date.now(); p.speed(1); p.seek(want + 0.3) } }
    else p.speed(n.sound || far < 0.25 ? 1 : off < 0 ? 1.25 : 0.75)
  }, [clock])
  useEffect(() => { const t = setInterval(follow, 500); return () => clearInterval(t) }, [follow])
  useEffect(() => { jumped.current = 0; follow() }, [follow, room.restarts])      // somebody moved the song: go there at once

  const cover = !song ? null : failed ? <><b>{copy.watch.failed}</b><button className="sm" onClick={again}>{copy.gone.retry}</button></>
    : on && refused === songId ? <><b>{song.title}</b>{copy.watch.blocked}</>
    : room.scene === 'next' ? <>{copy.watch.next}<b>{singers(song)}</b>{song.title}</>
    : room.scene === 'score' ? <b>{copy.tv.sung(singers(song))}</b> : null
  return (
    <>
      <div className="watch" data-testid="watch">
        {on && !cover && <p>{copy.watch.opening}</p>}          {/* seen only until the player arrives */}
        <div className="film" hidden={cover !== null} data-ready={ready}><div ref={host} key={attempt} /></div>
        {cover && <div className="card">{cover}</div>}
      </div>
      {stuck && on && !paused && !cover && <div className="turn" role="status">{copy.own.tap}</div>}
    </>
  )
}
