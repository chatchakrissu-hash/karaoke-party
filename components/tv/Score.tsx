'use client'
import { useEffect, useState, type ReactNode } from 'react'
import { copy } from '@/lib/copy'
import { singers, type Song } from '@/lib/useRoom'

/** How long the room has to score a song. Nobody to ask: a short bow. Everybody has answered: long enough to read it. */
export const scoreTime = (judges: number, votes: number) => (!judges ? 8000 : votes >= judges ? 4000 : 15_000)

/** After a song: tells friends where to press, then shows their average. `time` restarts the seconds, so give it as the key too. */
export function Score({ song, malai, judges, votes, time, fan, children }: { song: Song; malai: number; judges: number; votes: { avg: number; n: number } | null; time: number; fan: [string, number] | null; children: ReactNode }) {
  const [left, setLeft] = useState(time / 1000)
  useEffect(() => { const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000); return () => clearInterval(t) }, [])
  const open = judges > (votes?.n ?? 0)
  return (
    <div className="scene mid scorecard">
      <img src="/art/trophy.webp" alt="" />
      <div>
        {votes ? (
          <><p>{copy.tv.scored(singers(song))}</p><div className="big" data-testid="score">{votes.avg}</div><p className="stars">{copy.tv.from(votes.n, malai)}</p></>
        ) : (
          <><p>{copy.tv.sung(singers(song))}</p><h1>{judges ? copy.tv.voteNow : copy.tv.noJudges}</h1><p className="stars">{judges ? copy.tv.voteHow : copy.tv.noJudgesLine}</p></>
        )}
        {open && <p className="stars" data-testid="votetime">{copy.tv.voteLeft(left)}</p>}
      </div>
      {fan && fan[1] > 2 && <p className="fan" data-testid="fan"><img src="/art/cheer-fever.webp" alt="" />{copy.tv.fan(...fan)}</p>}
      {children}
    </div>
  )
}
