import { copy, type Cheer } from '@/lib/copy'
import { CheerIcon } from '@/components/ui/bits'
import type { Shout, Throw } from './useCrowd'

/** How each cheer moves, how many fly at once (more for quick taps) and how big, in hundredths of the TV's width. */
const MOVES: Record<Cheer, { move: string; count: number; size: number }> = {
  malai: { move: 'fall', count: 5, size: 6.5 }, rose: { move: 'spin', count: 6, size: 5.5 }, gold: { move: 'flip', count: 6, size: 5.5 },
  heart: { move: 'rise', count: 6, size: 5.5 }, glow: { move: 'sway', count: 4, size: 8 }, drum: { move: 'shake', count: 3, size: 8.5 },
  clap: { move: 'pop', count: 5, size: 6.5 }, shout: { move: 'pop', count: 4, size: 7.5 }, laugh: { move: 'pop', count: 4, size: 7.5 }, encore: { move: 'pop', count: 3, size: 8.5 },
  crown: { move: 'drop', count: 2, size: 10.5 }, toast: { move: 'clink', count: 3, size: 9 }, firework: { move: 'boom', count: 4, size: 11 },
}
const PAPER = ['#FFD45C', '#FF8FA0', '#FFF7F3', '#17A398', '#FFC93C']

/** A steady "random" number from 0 to 1 for one piece of one cheer, so a redraw does not move it. */
const luck = (key: number, i: number) => { const x = Math.sin(key * 9973 + i * 78.233) * 43758.5453; return x - Math.floor(x) }

/** What one cheer throws into the air beside the clip. */
function Pieces({ of, side }: { of: Throw; side: number }) {
  const { move, count, size } = MOVES[of.kind], many = Math.min(count + 2, count + Math.floor(of.n / 3))
  return Array.from({ length: many }, (_, i) => {
    const r = (n: number) => luck(of.key, side * 50 + i * 7 + n)
    const style = { '--w': `${size}cqw`, '--x': `${r(1) * (13 - size)}cqw`, '--y': `${2 + ((i + r(2)) / many) * 42}cqw`, '--d': `${i * 0.13 + r(3) * 0.2}s`, '--s': 0.8 + r(4) * 0.4, '--r': `${(r(5) - 0.5) * 50}deg` } as React.CSSProperties
    return <span key={i} className={`fx fx-${move}`} style={style}><CheerIcon kind={of.kind} /></span>
  })
}

/** The meter is full: paper rains down and the party poppers go off. */
function Paper({ side }: { side: number }) {
  return (
    <>
      {Array.from({ length: 26 }, (_, i) => {
        const r = (n: number) => luck(0.37 + side, i * 7 + n)
        return <i key={i} className="paper" style={{ left: `${r(1) * 12}cqw`, background: PAPER[i % PAPER.length], animationDelay: `${-r(2) * 3}s`, animationDuration: `${2.2 + r(3) * 1.6}s`, width: `${0.7 + r(4) * 0.7}cqw` }} />
      })}
      <img src="/art/cheer-confetti.webp" alt="" className={`popper ${side ? 'flip' : ''}`} />
    </>
  )
}

/** Two strips of flying cheers. They sit where there is no clip; what flies out of them is cut off. */
export function Wings({ throws, fever, className = '' }: { throws: Throw[]; fever: boolean; className?: string }) {
  return [0, 1].map((side) => <div key={side} className={`wing ${className}`} aria-hidden>{fever && <Paper side={side} />}{throws.map((t) => <Pieces key={t.key} of={t} side={side} />)}</div>)
}

export function Chips({ shouts, fever }: { shouts: Shout[]; fever: boolean }) {
  return (
    <>
      {fever && <div className="chip hot" role="status"><img src="/art/cheer-fever.webp" alt="" className="i" /><b>{copy.tv.fever}</b></div>}
      {shouts.slice(fever ? -2 : -3).map((s) => s.kind
        ? <div key={s.key} className="chip"><CheerIcon kind={s.kind} /><span>{s.name} {copy.cheer.kinds[s.kind]}</span>{s.n > 1 && <b key={s.n} className="times">×{s.n}</b>}</div>
        : <div key={s.key} className="chip words"><b>{s.name}</b><span>{s.text}</span></div>)}
    </>
  )
}

/**
 * The room answers the singer. YouTube does not allow anything on top of its player, so the clip steps
 * back and the cheers fill the space around it: both wings and the strip below, never the clip itself.
 */
export function Crowd({ shouts, throws, fever, meter, malai, note }: { shouts: Shout[]; throws: Throw[]; fever: boolean; meter: number; malai: number; note?: string }) {
  return (
    <div className="crowd">
      <Wings throws={throws} fever={fever} />
      <div className="band">
        <div className="row3" data-testid="cheers">
          {malai > 0 && <div className="mal" data-testid="malai"><CheerIcon kind="malai" /><span>{malai}</span></div>}
          {note ? <div className="chip" role="status">{note}</div> : <Chips shouts={shouts} fever={fever} />}
        </div>
        <div className={`meter ${fever ? 'hot' : ''}`} data-testid="meter" data-full={Math.round((fever ? 1 : meter) * 100)}><span>{copy.tv.meter}</span><i><b style={{ width: `${(fever ? 1 : meter) * 100}%` }} /></i></div>
      </div>
    </div>
  )
}
