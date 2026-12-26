'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Maximize, Play } from 'lucide-react'
import { call } from '@/lib/backend'
import { copy } from '@/lib/copy'
import { nextNewYear, untilText } from '@/lib/newyear'
import { BUFFERING, Player, PLAYING } from '@/lib/player'
import { fillScreen, freeScreen, useFilled } from '@/lib/screen'
import { clipTime, singers, sings, useRoom } from '@/lib/useRoom'
import { CheerIcon, Mic, Qr, useAwake, useYear } from '@/components/ui/bits'
import { Chips, Crowd, Wings } from './Crowd'
import { NewYear } from './NewYear'
import { Score, scoreTime } from './Score'
import { useCrowd } from './useCrowd'

export const TV_ROOM = 'karaoke-tv-room'

/** Keeps trying until the network is back: a dropped request must not freeze the show. */
function insist(run: () => Promise<unknown>, wait: number) {
  let t = setTimeout(async function go() {
    try { await run() } catch { t = setTimeout(go, 3000) }
  }, wait)
  return () => clearTimeout(t)
}

export function Tv() {
  const router = useRouter()
  const year = useYear()
  useAwake()
  const [seat, setSeat] = useState<{ id: string; claim: string } | null>(null)
  const [origin, setOrigin] = useState('')
  const [votes, setVotes] = useState<{ song: number; avg: number; n: number } | null>(null)
  const [refused, setRefused] = useState<number | null>(null)
  const [tap, setTap] = useState(false)
  const [offline, setOffline] = useState(false)
  const [left, setLeft] = useState(Infinity)

  useEffect(() => {
    setOrigin(location.origin)
    const kept = localStorage.getItem(TV_ROOM)
    if (kept) setSeat(JSON.parse(kept) as { id: string; claim: string })
    else router.replace('/')
  }, [router])

  const { hear: cheers, follow, forget, biggest, shouts, throws, cheering, malai, fever, meter } = useCrowd()
  const hear = useCallback((event: string, p: Record<string, unknown>) => {
    if (event === 'votes') setVotes(p as { song: number; avg: number; n: number }); else cheers(event, p)
  }, [cheers])

  const { room, live, error, clock, serverNow, me } = useRoom('tv', seat?.id ?? null, hear)
  const id = room?.id, scene = room?.scene, song = room?.current ?? null, songId = song?.id ?? null
  const party = left < 10_000 && left > -14_000
  const judges = room && song ? room.members.filter((m) => !sings(song, m.id)).length : 0
  useEffect(() => { forget() }, [forget, room?.v])   // the fresh state already counts the garlands
  useEffect(() => { follow(songId, judges) }, [follow, songId, judges])

  const quit = useCallback(() => { localStorage.removeItem(TV_ROOM); freeScreen(); router.replace('/') }, [router])
  const replaced = Boolean(me && room && room.tv !== me)
  useEffect(() => { if (scene === 'closed' || replaced || error?.code === 'NOT_IN_ROOM') quit() }, [scene, replaced, error, quit])

  // ── the player ──
  const host = useRef<HTMLDivElement>(null)
  const player = useRef<Player | null>(null)
  // ── full screen, or the clip beside the queue. The room remembers it, so the owner's phone can change it too ──
  const [wide, setWide] = useState(true)
  useEffect(() => { if (room) setWide(room.wide) }, [room?.wide, id])      // eslint-disable-line react-hooks/exhaustive-deps
  const now = useRef({ id, songId, scene, paused: room?.paused ?? false, party, wide })
  useEffect(() => { now.current = { id, songId, scene, paused: room?.paused ?? false, party, wide } })
  const resize = useCallback((to: boolean) => {
    setWide(to)                                                            // at once; the room hears about it a moment later
    void call('tv', 'set_wide', { p_room: now.current.id, p_wide: to }).catch(() => {})
  }, [])
  useEffect(() => {
    const smaller = () => { if (now.current.scene === 'sing' && now.current.wide) resize(false) }
    const left = () => { if (!document.fullscreenElement) smaller() }      // Esc, or the browser's own way out
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') smaller() }
    document.addEventListener('fullscreenchange', left); window.addEventListener('keydown', key)
    return () => { document.removeEventListener('fullscreenchange', left); window.removeEventListener('keydown', key) }
  }, [resize])

  const report = useCallback(() => {
    const n = now.current, p = player.current
    if (n.id && p) void call('tv', 'tick', { p_room: n.id, p_song: n.scene === 'sing' ? n.songId : null, p_pos: p.time, p_dur: p.length }).catch(() => {})
  }, [])

  useEffect(() => {
    if (!host.current || player.current) return
    const p = new Player(host.current, {
      ended: () => { const n = now.current; if (n.scene === 'sing') insist(() => call('tv', 'set_scene', { p_room: n.id, p_song: n.songId, p_scene: 'score' }), 0) },
      // Nothing may lie on the clip, so a press on it is heard through YouTube itself: it pauses. The room did not
      // ask for a pause, so play on and change the size instead.
      halted: () => {
        const n = now.current, p = player.current
        if (!p || p.time > p.length - 1.5) return                           // the end of the clip also counts as a pause for a moment
        if (n.scene !== 'sing' || n.paused || n.party || !host.current?.contains(document.activeElement)) return
        (document.activeElement as HTMLElement).blur(); window.focus()      // so the next press, and the Esc key, are heard as well
        p.play()
        resize(!n.wide)
      },
      playing: () => { setTap(false); setOffline(false); report() },
      refused: () => setRefused(now.current.songId),
      offline: () => setOffline(true),
    })
    player.current = p
    return () => { p.destroy(); player.current = null }
  }, [report, resize, seat])

  const at = useRef(0)
  useEffect(() => { at.current = room?.pos ?? 0 }, [room?.pos])
  const video = song?.video
  useEffect(() => {
    if (scene === 'sing' && video) player.current?.load(video, at.current > 3 ? at.current : 0, now.current.paused)   // a reloaded TV picks up where it was
    else player.current?.stop()
    setTap(false)
  }, [scene, songId, video])

  const paused = Boolean(room?.paused) || party
  useEffect(() => { if (scene === 'sing') { if (paused) player.current?.pause(); else player.current?.play() } }, [paused, scene, songId])
  const restarts = useRef(room?.restarts)
  useEffect(() => {
    if (restarts.current !== undefined && room?.restarts !== restarts.current) player.current?.seek(at.current)   // the start, or wherever someone moved the song to
    restarts.current = room?.restarts
  }, [room?.restarts])

  // ── the running order: next → sing → score → next … ──
  const heard = votes?.song === songId ? votes : null
  const judging = scoreTime(judges, heard?.n ?? 0)
  const waiting = Boolean(room?.started && room.queue.length)
  useEffect(() => {
    if (!id || party) return
    const next = () => call('tv', 'next_song', { p_room: id, p_after: songId })
    if (scene === 'next') return insist(() => call('tv', 'set_scene', { p_room: id, p_song: songId, p_scene: 'sing' }), 3800)
    if (scene === 'score') return insist(next, judging)
    if (scene === 'lobby' && waiting) return insist(next, 4000)          // the party has begun: a new booking starts by itself
    if (scene === 'sing' && refused === songId) return insist(next, 4000)
  }, [id, scene, songId, waiting, party, refused, judging])

  // ── once a moment: progress bar, drift, autoplay check, midnight ──
  const bar = useRef<HTMLElement>(null)
  useEffect(() => {
    let sent = 0, idle = 0
    const rehearse = new URLSearchParams(location.search).has('countdown') ? Date.now() + 14_000 : 0
    const target = nextNewYear(serverNow())
    const t = setInterval(() => {
      const l = rehearse ? rehearse - Date.now() : target - serverNow()
      setLeft(l < 40_000 ? l : Math.ceil(l / 60_000) * 60_000)          // to the minute until it matters, so the TV is not redrawn all night
      const n = now.current, p = player.current
      if (!n.id || !p) return
      const since = Date.now() - sent
      if (n.scene !== 'sing') { if (since > 60_000) { sent = Date.now(); report() } return }
      if (bar.current) bar.current.style.width = `${p.length ? (p.time / p.length) * 100 : 0}%`
      if (n.paused || n.party) { idle = 0; if (since > 60_000) { sent = Date.now(); report() } return }
      const running = p.state === PLAYING
      const drift = running && Math.abs(p.time - clipTime(clock.current)) > 1.2
      if (running && (since > 15_000 || (drift && since > 2000))) { sent = Date.now(); report() }
      idle = running || p.state === BUFFERING ? 0 : idle + 1
      if (idle === 12) setTap(true)                    // six seconds of nothing: the browser wants a click first
    }, 500)
    return () => clearInterval(t)
  }, [clock, report, serverNow])

  const filled = useFilled()
  if (!seat) return <main className="stagepage" />
  const code = room?.code ?? ''
  const start = () => { fillScreen(); if (id) insist(() => call('tv', 'next_song', { p_room: id, p_after: null }), 0) }
  const joinQr = <Qr text={`${origin}/r/${code}`} label={copy.tv.scan} />
  const joinPanel = <div className="panel scan">{joinQr}<div>{copy.tv.scanShort}<b>{code}</b></div></div>
  const lost = offline || (error?.code === 'OFFLINE' && !live)
  const blocked = refused !== null && refused === songId
  const full = scene === 'sing' && wide && !paused && !tap && !blocked        // singing: the clip is the whole screen. Anything else to read or press brings the stage back
  const garlands = (song?.malai ?? 0) + malai

  return (
    <main className="stagepage">
      <div className={`tv ${scene === 'sing' ? '' : 'curtain'} ${full ? 'full' : ''} ${full && (cheering || lost) ? 'cheering' : ''} ${fever ? 'fever' : ''}`} data-scene={scene ?? 'loading'} data-live={live}>
        {scene === 'claim' && (
          <div className="scene lobby">
            <Mic className="art" />
            <div className="txt">
              <h1>{copy.tv.claimTitle[0]}<br />{copy.tv.claimTitle[1]}</h1><p>{copy.tv.claimLine}</p>
              <div className="join"><Qr text={`${origin}/claim#${seat.claim}`} label={copy.tv.claimLine} />
                <div className="code">{copy.tv.claimOnce}<br /><button className="start ghost" onClick={() => insist(async () => { await call('tv', 'close_room', { p_room: seat.id }); quit() }, 0)}>{copy.tv.cancel}</button></div></div>
            </div>
          </div>
        )}

        {room && scene === 'lobby' && (
          <div className="scene lobby">
            <Mic className="art" />
            <div className="txt">
              <h1>{copy.home.title[0]}<br />{copy.home.title[1]} {year}</h1><p>{copy.tv.waiting(room.queue.length)}</p>
              <div className="join">{joinQr}
                <div className="code">{copy.tv.scan}<b data-testid="code">{code}</b>
                  {room.queue.length > 0 && <button className="start" onClick={start}><Play className="i" aria-hidden />{copy.tv.start}</button>}</div></div>
            </div>
            <p className="here">{copy.tv.here(room.members.map((m) => m.name))}</p>
          </div>
        )}

        <div className="scene" hidden={scene !== 'sing'}>
          <div className="clip"><div ref={host} />{blocked && <div className="cover"><b>{song?.title}</b>{copy.tv.blocked}</div>}</div>
          {song && full && <><h1 className="sr-only" data-testid="singer">{singers(song)}</h1>{(cheering || lost) && <Crowd shouts={shouts} throws={throws} fever={fever} meter={meter} malai={garlands} note={lost ? copy.tv.offline : undefined} />}</>}
          {room && song && !full && (
            <>
              <div className="side">
                {joinPanel}
                <div className="panel up"><h2>{copy.tv.upNext[room.order]}</h2>
                  <ol data-testid="upnext">
                    {room.queue.slice(0, 2).map((s) => <li key={s.id}><b>{singers(s)}</b><span>{s.title}</span></li>)}
                    {room.queue.length > 2 && <li>{copy.tv.more(room.queue.length - 2)}</li>}
                    {!room.queue.length && <li>{copy.tv.noQueue}</li>}
                  </ol>
                  {left > 0 && left < 30 * 864e5 && <p className="left">{copy.tv.toNewYear(untilText(left))}</p>}
                </div>
              </div>
              {cheering && <Wings throws={throws} fever={fever} className="near" />}
              <div className="sing">
                <div><h1 data-testid="singer">{singers(song)}</h1><p>{song.title} · {song.artist}</p><div className="bar"><i ref={bar} /></div></div>
                {garlands > 0 && <div className="mal" data-testid="malai"><CheerIcon kind="malai" /><span>{garlands}</span></div>}
                <div className="cheers" data-testid="cheers">
                  {tap && <button className="start" onClick={() => { fillScreen(); player.current?.play() }}><Play className="i" aria-hidden />{copy.tv.tap}</button>}
                  {!tap && <Chips shouts={shouts} fever={fever} />}
                </div>
              </div>
            </>
          )}
        </div>

        {song && scene === 'next' && <div className="scene mid"><p>{copy.tv.ready}</p><h1 data-testid="nextup">{singers(song)}</h1><p>{song.title} · {song.artist}</p></div>}

        {song && scene === 'score' && <Score key={`${songId}-${judging}`} song={song} malai={song.malai} judges={judges} votes={heard} time={judging} fan={biggest()}>{joinPanel}</Score>}

        {!full && scene && (!filled || !wide) && <button className="fullbtn" aria-label={copy.tv.full} title={copy.tv.full} onClick={() => { fillScreen(); if (!wide) resize(true) }}><Maximize aria-hidden /></button>}
        {party && <NewYear left={left} year={year} />}
        {lost && !full && <p className="offline" role="status">{copy.tv.offline}</p>}
      </div>
    </main>
  )
}
