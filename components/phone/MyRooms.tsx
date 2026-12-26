'use client'
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { call, known } from '@/lib/backend'
import { copy } from '@/lib/copy'
import { problem } from '@/lib/problems'

type Mine = { code: string; owner: boolean; people: number }

/** The way back for someone who left the room's page by accident. Shows only rooms they are already in and that are still open. */
export function MyRooms() {
  const router = useRouter()
  const [rooms, setRooms] = useState<Mine[] | 'loading' | null>(null)
  const [error, setError] = useState('')
  const look = useCallback(async () => {
    if (!known('phone')) return                                  // never been in a room: nothing to ask
    setRooms('loading'); setError('')
    try { setRooms(await call<Mine[]>('phone', 'my_rooms')) } catch (e) { setRooms(null); setError(problem(e).message) }
  }, [])
  useEffect(() => { void look() }, [look])

  if (!error && (!rooms || rooms.length === 0)) return null
  return (
    <section className="mine" aria-labelledby="mine">
      <h2 id="mine">{copy.home.mine}</h2>
      {error && <div className="row"><p className="g" role="alert">{error}</p><button className="sm alt" onClick={look}>{copy.gone.retry}</button></div>}
      {rooms === 'loading' && <div className="row skeleton" role="status" aria-label={copy.gone.loading}><div className="g"><b /><span /></div></div>}
      {Array.isArray(rooms) && rooms.map((r) => (
        <div className="row" key={r.code}>
          <div className="g"><b>{copy.now.room(r.code)}</b><span>{copy.home.mineLine(r.owner, r.people)}</span></div>
          <button className="sm" aria-label={copy.home.backTo(r.code)} onClick={() => router.push(`/r/${r.code}`)}>{copy.home.back}</button>
        </div>
      ))}
    </section>
  )
}
