'use client'
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { copy } from '@/lib/copy'
import { lineAt, pickSheet, sungPart, type Sheet } from '@/lib/lyrics'
import { clipTime, type Clock, type Room } from '@/lib/useRoom'
import type { Act, Page } from './Phone'

type Found = { song: number; sheets: Sheet[] | null }          // null = could not load

export function Lyrics({ room, act, clock, go }: { room: Room; act: Act; clock: RefObject<Clock>; go: (p: Page) => void }) {
  const song = room.current
  const [found, setFound] = useState<Found | null>(null)
  const [dur, setDur] = useState(0)
  const [line, setLine] = useState(-1)
  const [wait, setWait] = useState(0)
  const [sync, setSync] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const held = useRef(0)
  const id = song?.id, title = song?.title, artist = song?.artist, lead = song?.lead ?? 0, fix = song?.fix ?? 0

  const load = useCallback(async () => {
    if (id === undefined || !title) return
    setFound(null); setSync(false); setLine(-1)
    let sheets: Sheet[] | null = null
    try {
      const r = await fetch(`/api/lyrics?${new URLSearchParams({ t: title, a: artist ?? '' })}`)
      if (r.ok) sheets = (await r.json()) as Sheet[]
    } catch { /* shown as "could not load" with a retry button */ }
    setFound({ song: id, sheets })
  }, [id, title, artist])
  useEffect(() => { void load() }, [load])

  const ready = found?.song === id ? found : null
  const lines = useMemo(() => (ready?.sheets ? pickSheet(ready.sheets, dur, lead)?.lines ?? null : null), [ready, dur, lead])

  useEffect(() => {
    const t = setInterval(() => {
      const c = clock.current
      setDur(Math.round(c.dur))
      if (!lines) return
      const sung = clipTime(c) + fix - lead
      setLine(lineAt(lines, sung))
      setWait(room.scene === 'sing' ? Math.max(0, Math.ceil((lines[0]?.at ?? 0) - sung)) : 0)
    }, 200)
    return () => clearInterval(t)
  }, [clock, lines, fix, lead, room.scene])

  // follow the song, unless a finger moved the page a moment ago
  useEffect(() => {
    const b = box.current, row = b?.children[line] as HTMLElement | undefined
    if (!b || !row || Date.now() < held.current) return
    b.scrollTo({ top: row.offsetTop - b.clientHeight * 0.32, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' })
  }, [line, sync])

  // the colour runs through the words as on the TV. Drawn straight onto the line: sixty redraws a second are not React's job
  useEffect(() => {
    const words = box.current?.children[line]?.firstElementChild as HTMLElement | null | undefined
    if (!lines || !words) return
    let next = 0
    const draw = () => { words.style.setProperty('--p', `${(sungPart(lines, line, clipTime(clock.current) + fix - lead) * 100).toFixed(1)}%`); next = requestAnimationFrame(draw) }
    draw()
    return () => cancelAnimationFrame(next)
  }, [line, lines, sync, clock, fix, lead])
  const hold = () => { held.current = Date.now() + 4000 }

  const say = (t: string, l: string, action?: React.ReactNode) => (
    <div className="page"><h1 className="sr-only">{copy.nav.lyrics}</h1><div className="empty" role="status"><img src="/art/empty-stage.webp" alt="" /><b>{t}</b>{l}{action}</div></div>
  )
  if (!song) return room.queue.length ? say(copy.lyrics.nobody, copy.lyrics.waitStart) : say(copy.lyrics.nobody, copy.lyrics.first, <button className="btn" onClick={() => go('add')}>{copy.nav.add}</button>)
  if (!ready) return say(copy.lyrics.loading, song.title)
  if (!ready.sheets) return say(copy.lyrics.failed, copy.lyrics.failedLine, <button className="btn" onClick={load}>{copy.lyrics.retry}</button>)
  if (!lines && !dur && ready.sheets.length) return say(copy.lyrics.loading, song.title)       // the clip's length decides which version is right
  if (!lines) return say(copy.lyrics.none, copy.lyrics.noneLine)

  const set = (value: number, done?: string) => act('fix_lyrics', { p_song: song.id, p_fix: Math.round(value * 10) / 10 }, done)
  const at = (i: number) => { setSync(false); void set((lines[i]?.at ?? 0) - clipTime(clock.current) + lead, copy.lyrics.synced) }
  const off = Math.abs(fix).toFixed(1)

  return (
    <div className="lyr">
      <h1 className="sr-only">{copy.nav.lyrics}</h1>
      {wait > 0 && <p className="intro">{copy.lyrics.intro(wait)}</p>}
      <div className={`lines ${sync ? 'sync' : ''}`} ref={box} tabIndex={0} aria-label={copy.nav.lyrics} onWheel={hold} onTouchMove={hold} data-testid="lines" data-line={line}>
        {lines.map((l, i) => sync
          ? <button key={i} className={i === line ? 'on' : ''} onClick={() => at(i)}>{l.text}</button>
          : <p key={i} className={i === line ? 'on' : ''}><span>{l.text}</span></p>)}
      </div>
      <div className="off">
        <span>{copy.lyrics.off}<br /><b data-testid="fix">{sync ? copy.lyrics.tap : fix > 0 ? copy.lyrics.faster(off) : fix < 0 ? copy.lyrics.slower(off) : copy.lyrics.fine}</b></span>
        <button onClick={() => setSync(!sync)}>{sync ? copy.lyrics.cancel : copy.lyrics.sync}</button>
        <button onClick={() => set(fix - 0.5)}>{copy.lyrics.minus}</button>
        <button onClick={() => set(fix + 0.5)}>{copy.lyrics.plus}</button>
      </div>
    </div>
  )
}
