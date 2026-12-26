'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { call } from '@/lib/backend'
import type { Cheer } from '@/lib/copy'
import { problem } from '@/lib/problems'

const EVERY = 600, MOST = 10, KEEP = 40          // the database takes one message per half second from each person, ten taps in each

/**
 * Lets people tap as fast as they like. The page answers every tap at once; the taps travel together,
 * one message at a time, so nothing is lost and the project's message allowance is safe.
 */
export function useTaps(room: string) {
  const [combo, setCombo] = useState(0)
  const waiting = useRef(new Map<Cheer, number>()), sending = useRef(false), over = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(over.current), [])

  const send = useCallback(async () => {
    if (sending.current) return
    sending.current = true
    for (let next = [...waiting.current][0]; next; next = [...waiting.current][0]) {
      const [kind, all] = next, n = Math.min(all, MOST), began = Date.now()
      waiting.current.delete(kind)
      if (all > n) waiting.current.set(kind, all - n)
      try {
        const took = await call<number | null>('phone', 'cheer', { p_room: room, p_kind: kind, p_n: n })
        if (took === 0) waiting.current.set(kind, (waiting.current.get(kind) ?? 0) + n)          // arrived a moment too soon: goes again
        if (took === -1) waiting.current.clear()                                                  // the song has ended
      } catch (e) { waiting.current.clear(); toast.error(problem(e).message) }
      await new Promise((r) => setTimeout(r, Math.max(0, EVERY - (Date.now() - began))))
    }
    sending.current = false
  }, [room])

  const tap = useCallback((kind: Cheer) => {
    waiting.current.set(kind, Math.min(KEEP, (waiting.current.get(kind) ?? 0) + 1))
    setCombo((c) => c + 1); clearTimeout(over.current)
    over.current = setTimeout(() => setCombo(0), 1600)
    void send()
  }, [send])
  return { tap, combo }
}
