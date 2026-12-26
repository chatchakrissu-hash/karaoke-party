'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CHEERS, CheerSound, SOUNDS } from '@/lib/cheerSound'
import type { Cheer } from '@/lib/copy'
import { cheerArt } from '@/components/ui/bits'

/** A label under the clip: who, and either what they did (and how many times) or what they wrote. */
export type Shout = { key: number; name: string; n: number; at: number; kind?: Cheer; text?: string }
/** One handful thrown into the air. */
export type Throw = { key: number; kind: Cheer; n: number }

const CALM = 6000, LABEL = 5000, TEXT = 9000, FEVER = 9000, SAME = 2500

/** How many cheers fill the meter: more people, more cheering, but one eager friend can still do it alone. */
export const feverAt = (people: number) => 14 + 8 * Math.max(1, people)

/**
 * Everything the TV remembers about the cheering during one song. It is counted here and nowhere else:
 * the meter and the biggest fan cost no extra messages.
 */
export function useCrowd() {
  const [shouts, setShouts] = useState<Shout[]>([])
  const [throws, setThrows] = useState<Throw[]>([])
  const [cheering, setCheering] = useState(false)
  const [malai, setMalai] = useState(0)
  const [energy, setEnergy] = useState(0)
  const [fever, setFever] = useState(false)
  const now = useRef({ energy: 0, goal: feverAt(1), fever: false, song: null as number | null })
  const fans = useRef(new Map<string, number>())
  const sound = useRef<CheerSound | null>(null)
  const calm = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    const s = new CheerSound(), unlock = () => s.unlock()
    sound.current = s
    // sounds and pictures ahead of time, a little at a time, so the first cheer of the night is not late
    const early = SOUNDS.map((k, i) => setTimeout(() => { s.prepare(k); if (k !== 'say') new Image().src = k === 'fever' ? '/art/cheer-fever.webp' : cheerArt(k) }, 1500 + i * 400))
    window.addEventListener('pointerdown', unlock); window.addEventListener('keydown', unlock)
    return () => { early.forEach(clearTimeout); clearTimeout(calm.current); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); s.close() }
  }, [])

  // the meter leaks, so it takes a burst of cheering rather than an evening of it
  const warm = energy > 0
  useEffect(() => {
    if (!warm) return
    const t = setInterval(() => { now.current.energy = Math.max(0, now.current.energy - 0.7); setEnergy(now.current.energy) }, 500)
    return () => clearInterval(t)
  }, [warm])

  const busy = useCallback((ms: number) => {
    setCheering(true); clearTimeout(calm.current)
    calm.current = setTimeout(() => setCheering(false), ms)      // the clip grows back once the room is quiet, not between two cheers
  }, [])
  const label = useCallback((s: Omit<Shout, 'key' | 'at'>, stay: number) => {
    const at = Date.now()
    setShouts((l) => {
      const same = s.kind && l.find((x) => x.name === s.name && x.kind === s.kind && at - x.at < SAME)
      return same ? l.map((x) => (x === same ? { ...x, n: x.n + s.n, at } : x)) : [...l.slice(-5), { ...s, key: Math.random(), at }]
    })
    setTimeout(() => setShouts((l) => l.filter((x) => Date.now() - x.at < (x.text ? TEXT : LABEL) - 50)), stay)
  }, [])

  const hear = useCallback((event: string, p: Record<string, unknown>) => {
    const name = String(p.name), r = now.current
    if (event === 'say') { label({ name, n: 1, text: String(p.text) }, TEXT); sound.current?.play('say'); busy(TEXT + 500) }
    if (event !== 'cheer') return
    const kind = p.kind as Cheer, n = Number(p.n ?? 1), t: Throw = { key: Math.random(), kind, n }
    if (!CHEERS.includes(kind)) return                            // a newer phone than this page: skip what we cannot draw
    label({ name, n, kind }, LABEL)
    setThrows((l) => [...l.slice(-7), t]); setTimeout(() => setThrows((l) => l.filter((x) => x !== t)), 4600)
    if (kind === 'malai') setMalai((m) => m + n)
    fans.current.set(name, (fans.current.get(name) ?? 0) + n)
    if (r.fever) { sound.current?.play(kind); return busy(CALM) }
    r.energy += n
    if (r.energy < r.goal) { setEnergy(r.energy); sound.current?.play(kind); return busy(CALM) }
    r.energy = 0; r.fever = true; setEnergy(0); setFever(true); sound.current?.play('fever'); busy(FEVER + 500)
    setTimeout(() => { now.current.fever = false; setFever(false) }, FEVER)
  }, [busy, label])

  /** Tells the crowd which song it is cheering for and how many could be. A new song starts from nothing. */
  const follow = useCallback((song: number | null, people: number) => {
    now.current.goal = feverAt(people)
    if (now.current.song === song) return
    now.current.song = song; now.current.energy = 0
    fans.current.clear(); setEnergy(0); setShouts([]); setThrows([])
  }, [])
  const forget = useCallback(() => setMalai(0), [])
  const biggest = () => [...fans.current].sort((a, b) => b[1] - a[1])[0] ?? null

  return { hear, follow, forget, biggest, shouts, throws, cheering, malai, fever, meter: Math.min(1, energy / now.current.goal) }
}
