'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { backend, call, signIn, type Seat } from './backend'
import { problem, type Problem } from './problems'

export type Person = { id: string; name: string }
export type Song = {
  id: number; video: string; title: string; artist: string; lead: number; fix: number
  malai: number; score: number | null; by: string; partner: string | null; names: string[]
}
export type Scene = 'claim' | 'lobby' | 'next' | 'sing' | 'score' | 'closed'
export type Room = {
  id: string; v: number; code: string; scene: Scene; owner: string | null; tv: string | null
  wide: boolean; paused: boolean; restarts: number; pos: number; dur: number; now: number
  order: 'booked' | 'random'; listen: boolean; standby: boolean; countTo: number | null; started: boolean; current: Song | null; votes: number; members: Person[]; queue: Song[]
}
/** Where the clip is, plus when we heard it: seconds in between are counted here, not sent. */
export type Clock = { pos: number; dur: number; running: boolean; heard: number }

export const singers = (s: Song) => s.names.join(' กับ ')
export const sings = (s: Song | null, id: string) => Boolean(s && (s.by === id || s.partner === id))
/** The countdown page is on the screen, waiting or rehearsing, and the song is held. */
export const counting = (r: Room) => Boolean(r.standby || r.countTo)
export const clipTime = (c: Clock) => c.pos + (c.running ? (performance.now() - c.heard) / 1000 : 0)

const still: Clock = { pos: 0, dur: 0, running: false, heard: 0 }

/**
 * Keeps one room in step with the database. `on` receives the small messages that are not
 * part of the room's state: `removed` and `crowd` for phones, `cheer`, `say` and `votes` for the TV.
 */
export function useRoom(seat: Seat, id: string | null, on?: (event: string, payload: Record<string, unknown>) => void) {
  const [me, setMe] = useState('')
  const [room, setRoom] = useState<Room | null>(null)
  const [live, setLive] = useState(false)
  const [error, setError] = useState<Problem | null>(null)
  const clock = useRef<Clock>(still)
  const skew = useRef(0)
  const latest = useRef<Room | null>(null)
  const heard = useRef(on)
  useEffect(() => { heard.current = on })

  const take = useCallback((r: Room) => {
    if (latest.current && latest.current.id === r.id && r.v < latest.current.v) return
    latest.current = r
    clock.current = { pos: r.pos, dur: r.dur, running: r.scene === 'sing' && !r.paused, heard: performance.now() }
    skew.current = r.now * 1000 - Date.now()
    setRoom(r)
    setError(null)
  }, [])

  const refresh = useCallback(async () => {
    if (!id) return
    try { take(await call<Room>(seat, 'room_state', { p_room: id })) } catch (e) { setError(problem(e)) }
  }, [id, seat, take])

  useEffect(() => {
    if (!id) return
    let gone = false, tries = 0
    let channels: RealtimeChannel[] = []
    let timer: ReturnType<typeof setTimeout> | undefined
    const sb = backend(seat)

    const connect = async () => {
      if (gone) return
      for (const c of channels.splice(0)) void sb.removeChannel(c)
      await sb.realtime.setAuth()
      if (gone) return
      let failed = false
      // A project's very first connection is refused while the server prepares; asking again works.
      const status = (s: string) => {
        if (gone) return
        if (s === 'SUBSCRIBED') { tries = 0; setLive(true); void refresh() }
        else if (!failed && (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED')) {
          failed = true; setLive(false)
          timer = setTimeout(connect, Math.min(15_000, 700 * 2 ** tries++))
        }
      }
      const options = { config: { private: true } }
      channels = [
        sb.channel(`room:${id}`, options)
          .on('broadcast', { event: 'state' }, (m) => take(m.payload as Room))
          .on('broadcast', { event: 'pos' }, (m) => {
            const p = m.payload as { song: number; pos: number; dur: number }
            const r = latest.current
            if (r?.current?.id === p.song && r.scene === 'sing') clock.current = { pos: p.pos, dur: p.dur, running: !r.paused, heard: performance.now() }
          })
          .on('broadcast', { event: 'removed' }, (m) => heard.current?.('removed', m.payload))
          .on('broadcast', { event: 'crowd' }, (m) => heard.current?.('crowd', m.payload))
          .subscribe(status),
      ]
      if (seat === 'tv') {
        channels.push(sb.channel(`tv:${id}`, options)
          .on('broadcast', { event: 'cheer' }, (m) => heard.current?.('cheer', m.payload))
          .on('broadcast', { event: 'say' }, (m) => heard.current?.('say', m.payload))
          .on('broadcast', { event: 'votes' }, (m) => heard.current?.('votes', m.payload))
          .subscribe())
      }
    }

    signIn(seat).then((uid) => { if (!gone) { setMe(uid); void refresh(); void connect() } }).catch((e: unknown) => { if (!gone) setError(problem(e)) })
    const awake = () => { if (document.visibilityState === 'visible') void refresh() }
    document.addEventListener('visibilitychange', awake)
    window.addEventListener('online', awake)
    return () => {
      gone = true; clearTimeout(timer)
      document.removeEventListener('visibilitychange', awake); window.removeEventListener('online', awake)
      for (const c of channels) void sb.removeChannel(c)
      latest.current = null; clock.current = still; setLive(false)
    }
  }, [id, seat, refresh, take])

  // Without a live connection, ask now and then so the room still works, only slower.
  useEffect(() => {
    if (live || !id) return
    const t = setInterval(refresh, 8000)
    return () => clearInterval(t)
  }, [live, id, refresh])

  const serverNow = useCallback(() => Date.now() + skew.current, [])
  return { me, room, live, error, refresh, clock, serverNow }
}
