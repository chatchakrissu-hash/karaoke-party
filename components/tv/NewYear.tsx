import { copy } from '@/lib/copy'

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

/** Covers the TV for the last ten seconds of the year and a little after. */
export function NewYear({ left, year }: { left: number; year: number }) {
  return (
    <div className="scene mid night" data-testid="newyear">
      {left > 0 ? (
        <><p>{copy.tv.count}</p><div className="big count">{Math.ceil(left / 1000)}</div></>
      ) : (
        <>
          <div aria-hidden>{SPOTS.map(([x, y], i) => <Burst key={x} color={i} style={{ left: `${x}cqw`, top: `${y}cqw`, animationDelay: `${i * 0.38}s` }} />)}</div>
          <p>{copy.tv.wish}</p><h1>{copy.tv.newYear} {year}</h1>
        </>
      )}
    </div>
  )
}
