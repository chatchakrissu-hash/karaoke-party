'use client'
import { useCallback, useRef } from 'react'
import { call } from '@/lib/backend'

const GATHER = 250, EVERY = 1500
type Pile = { name: string; kind: string; n: number }
const rest = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * The screen hears every cheer and hands them on to all the phones, gathered: one message for the room every
 * second and a half, however many people tap. A lost one is not sent again; by then the moment has passed.
 */
export function useRelay() {
  const pile = useRef(new Map<string, Pile>()), going = useRef(false)
  return useCallback(async (room: string, p: Record<string, unknown>) => {
    const name = String(p.name), kind = String(p.kind), key = `${kind} ${name}`
    pile.current.set(key, { name, kind, n: (pile.current.get(key)?.n ?? 0) + Number(p.n ?? 1) })
    if (going.current) return
    going.current = true
    await rest(GATHER)
    while (pile.current.size) {
      const some = [...pile.current].slice(0, 12)               // as many as the database takes at once; the others go next
      for (const [k] of some) pile.current.delete(k)
      await call('tv', 'pass_cheers', { p_room: room, p_cheers: some.map(([, c]) => c) }).catch(() => {})
      await rest(EVERY)
    }
    going.current = false
  }, [])
}
