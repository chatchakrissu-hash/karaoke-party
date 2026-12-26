'use client'
import { useCallback, useState } from 'react'
import { copy, type Cheer } from '@/lib/copy'
import { CheerIcon } from '@/components/ui/bits'

type Line = { key: number; name: string; n: number; at: number; kind?: Cheer; text?: string }
type Rise = { key: number; kind: Cheer; x: number; d: number; s: number; r: number }
const CHEER = 4500, TEXT = 8000, SAME = 3000, MOST = 18

/** The cheering of the whole room on one phone. Your own taps already fly from your finger, so those are left out. */
export function useBuzz() {
  const [lines, setLines] = useState<Line[]>([])
  const [rises, setRises] = useState<Rise[]>([])
  const add = useCallback((l: Omit<Line, 'key' | 'at'>, stay: number) => {
    const at = Date.now()
    setLines((all) => {
      const same = l.kind && all.find((x) => x.name === l.name && x.kind === l.kind && at - x.at < SAME)
      return same ? all.map((x) => (x === same ? { ...x, n: x.n + l.n, at } : x)) : [...all.slice(-4), { ...l, key: Math.random(), at }]
    })
    setTimeout(() => setLines((all) => all.filter((x) => Date.now() - x.at < (x.text ? TEXT : CHEER) - 50)), stay)
  }, [])

  const hear = useCallback((p: Record<string, unknown>, mine: string) => {
    const said = p.said as { name: string; text: string } | undefined
    if (said) add({ name: said.name, text: said.text, n: 1 }, TEXT)
    for (const c of (p.cheers ?? []) as { name: string; kind: Cheer; n: number }[]) {
      if (c.name === mine || !(c.kind in copy.cheer.kinds)) continue               // or a cheer newer than this page
      add({ name: c.name, kind: c.kind, n: c.n }, CHEER)
      const some = Array.from({ length: Math.min(5, 1 + Math.ceil(c.n / 2)) }, (_, i): Rise => ({ key: Math.random(), kind: c.kind, x: Math.random() * 100, d: i * 0.16 + Math.random() * 0.2, s: 0.8 + Math.random() * 0.4, r: (Math.random() - 0.5) * 50 }))
      setRises((l) => [...l.slice(some.length - MOST), ...some])
      setTimeout(() => setRises((l) => l.filter((x) => !some.includes(x))), 3800)
    }
  }, [add])
  return { lines, rises, hear }
}

/** Names in the lower left, stickers rising on the right. Fingers go straight through: people are booking songs underneath. */
export function Buzz({ lines, rises }: { lines: Line[]; rises: Rise[] }) {
  return (
    <div className="buzz">
      <div className="risers" aria-hidden>{rises.map((f) => <span key={f.key} style={{ '--x': `${f.x}%`, '--d': `${f.d}s`, '--s': f.s, '--r': `${f.r}deg` } as React.CSSProperties}><CheerIcon kind={f.kind} /></span>)}</div>
      <div className="says" data-testid="buzz">
        {lines.slice(-3).map((l) => l.kind
          ? <p key={l.key}><CheerIcon kind={l.kind} /><span>{l.name} {copy.cheer.kinds[l.kind]}</span>{l.n > 1 && <b key={l.n}>×{l.n}</b>}</p>
          : <p key={l.key} className="words"><b>{l.name}</b><span>{l.text}</span></p>)}
      </div>
    </div>
  )
}
