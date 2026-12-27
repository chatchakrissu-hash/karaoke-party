'use client'
import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import { copy, type Cheer } from '@/lib/copy'
import { singers, type Room } from '@/lib/useRoom'
import { CheerIcon } from '@/components/ui/bits'
import { askToFeel, feels, GlowStick } from './GlowStick'
import type { Act } from './Phone'
import { useTaps } from './useTaps'

type Fly = { key: number; kind: Cheer; x: number; y: number; r: number }

/** `full` asks for the whole phone: the light stick is no use as half a screen under a clip. */
export function CheerPage({ room, act, serverNow, full }: { room: Room; act: Act; serverNow: () => number; full: (on: boolean) => void }) {
  const on = room.scene === 'sing' && room.current !== null
  const { tap, combo } = useTaps(room.id)
  const [flying, setFlying] = useState<Fly[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [stick, setStick] = useState(false)
  useEffect(() => { if (!stick) return; full(true); return () => full(false) }, [stick, full])
  const [sent, setSent] = useState(0)
  const air = useRef<HTMLDivElement>(null)                       // the page without the clip

  const press = (kind: Cheer) => (e: MouseEvent<HTMLButtonElement>) => {
    const b = e.currentTarget.getBoundingClientRect(), o = air.current?.getBoundingClientRect() ?? { left: 0, top: 0 }
    const f: Fly = { key: Math.random(), kind, x: b.left - o.left + b.width / 2 + (Math.random() - 0.5) * 40, y: b.top - o.top + 10, r: (Math.random() - 0.5) * 60 }
    navigator.vibrate?.(15)
    setFlying((l) => [...l.slice(-15), f]); setTimeout(() => setFlying((l) => l.filter((x) => x !== f)), 900)
    tap(kind)
  }
  const wave = useCallback(() => { navigator.vibrate?.(20); if (on) tap('glow') }, [on, tap])
  const say = async (words: string) => {
    setBusy(true)
    const ok = await act('say', { p_room: room.id, p_text: words })
    setBusy(false)
    if (ok) { const n = Date.now(); setSent(n); setTimeout(() => setSent((x) => (x === n ? 0 : x)), 2500) }      // said beside the heading: a toast would cover the buttons
    return ok
  }
  const write = async (e: FormEvent) => { e.preventDefault(); if (await say(text)) setText('') }

  return (
    <div className="page cheerpage">
      <h1>{on && room.current ? copy.cheer.title(singers(room.current)) : copy.cheer.idle}{combo > 1 && <b key={combo} className="combo" data-testid="combo">{copy.cheer.combo(combo)}</b>}</h1>
      <p className="sub">{on ? copy.cheer.line : copy.cheer.idleLine}</p>
      <div className="chg">
        {(Object.keys(copy.cheer.kinds) as Cheer[]).map((k) => (
          <button key={k} className={k === 'malai' ? 'big' : ''} disabled={!on} onClick={press(k)}><CheerIcon kind={k} />{copy.cheer.kinds[k]}</button>
        ))}
      </div>

      <h2><span id="say">{copy.cheer.say}</span><span className="saysent" role="status">{sent > 0 && copy.cheer.sent}</span></h2>
      <div className="chips quick" role="group" aria-labelledby="say">{copy.cheer.quick.map((q) => <button key={q} disabled={!on || busy} onClick={() => void say(q)}>{q}</button>)}</div>
      <form className="sayform" onSubmit={write} noValidate>
        <input className="in" value={text} maxLength={40} onChange={(e) => setText(e.target.value)} aria-label={copy.cheer.sayLabel} placeholder={copy.cheer.sayHint} autoComplete="off" enterKeyHint="send" />
        <button className="sm" disabled={!on || busy || !text.trim()}>{copy.cheer.send}</button>
      </form>

      <h2>{copy.cheer.stick}</h2>
      <div className="row stickrow"><CheerIcon kind="glow" /><p className="g sub">{feels() ? copy.cheer.stickLine : copy.cheer.stickLineTap}</p><button className="sm" onClick={() => { askToFeel(); setStick(true) }}>{copy.cheer.stickOpen}</button></div>

      <div className="flies" ref={air} aria-hidden>{flying.map((f) => <span key={f.key} style={{ left: f.x, top: f.y, '--r': `${f.r}deg` } as React.CSSProperties}><CheerIcon kind={f.kind} /></span>)}</div>
      {stick && <GlowStick serverNow={serverNow} wave={wave} close={() => setStick(false)} />}
    </div>
  )
}
