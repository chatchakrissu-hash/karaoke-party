import { useEffect, useState, type ReactNode } from 'react'
import { PartyPopper, Undo2 } from 'lucide-react'
import { copy } from '@/lib/copy'
import { A_YEAR_AWAY, countingTo, LAST_MINUTE, nextNewYear, thaiYear, timeLeft } from '@/lib/newyear'

const COLORS = ['#FFD45C', '#7FE3D8', '#FFFFFF', '#FF8FA0']
const SPOTS = [[4, 3], [70, 2], [36, -4], [12, 28], [74, 26], [46, 30]] as const

/** One firework going off. */
function Burst({ color, style }: { color: number; style: React.CSSProperties }) {
  return (
    <svg className="burst" viewBox="-50 -50 100 100" style={style}>
      <g stroke={COLORS[color % 4]} strokeWidth="3" strokeLinecap="round">
        {Array.from({ length: 14 }, (_, j) => <path key={j} d={`M0 ${j % 2 ? -20 : -26}V${j % 2 ? -34 : -47}`} transform={`rotate(${(j * 360) / 14})`} />)}
      </g>
    </svg>
  )
}

/**
 * The countdown page of the room's screen: hours and minutes while it stands by, the last minute one second at a
 * time, then the greeting. `test` is the moment a rehearsal calls midnight. It keeps its own time, from the server's
 * clock, and turns over exactly on the second, so two screens side by side agree.
 */
export function NewYear({ serverNow, test, rehearse, close, children }: { serverNow: () => number; test: number | null; rehearse: () => void; close: () => void; children?: ReactNode }) {
  const [now, setNow] = useState(serverNow)
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const turn = () => { const n = serverNow(); setNow(n); t = setTimeout(turn, ((((countingTo(n, test) - n) % 1000) + 1000) % 1000) + 5) }
    turn()
    return () => clearTimeout(t)
  }, [serverNow, test])

  const to = countingTo(now, test), left = to - now, trying = test === to
  const over = left <= 0 || left > A_YEAR_AWAY                    // the greeting stays until the room has heard it is over: never a glimpse of next year's wait
  const year = thaiYear(trying || !over ? nextNewYear(now) : now)
  const { days, clock } = timeLeft(left), second = Math.ceil(left / 1000)
  return (
    <div className="scene mid night" data-testid="newyear">
      {!over && left > LAST_MINUTE ? (
        <>
          <p>{copy.count.to} {year}</p>
          <div className="until" role="timer">{days > 0 && <span>{copy.count.days(days)}</span>}<b>{clock}</b></div>
          <div className="counts">
            <button className="start" onClick={rehearse}><PartyPopper aria-hidden />{copy.count.test}</button>
            <button className="start ghost" onClick={close}><Undo2 aria-hidden />{copy.count.close}</button>
          </div>
          {children}
        </>
      ) : !over ? (
        <><p>{copy.tv.count}</p><div className={`big count ${second <= 10 ? 'final' : ''}`} key={second <= 10 ? second : 'minute'} role="timer" data-testid="second">{second}</div></>
      ) : (
        <>
          <div aria-hidden>{SPOTS.map(([x, y], i) => <Burst key={x} color={i} style={{ left: `${x}cqw`, top: `${y}cqw`, animationDelay: `${i * 0.38}s` }} />)}</div>
          <p>{copy.tv.wish}</p><h1>{copy.tv.newYear} {year}</h1>
        </>
      )}
      {trying && <div className="trying"><span>{copy.count.testing}</span><button className="start ghost" onClick={close}>{copy.count.stop}</button></div>}
    </div>
  )
}
