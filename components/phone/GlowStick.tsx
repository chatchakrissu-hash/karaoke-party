'use client'
import * as Dialog from '@radix-ui/react-dialog'
import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { copy } from '@/lib/copy'
import { Place } from '@/components/ui/sheet'

const COLORS = ['#FFC93C', '#FF6F86', '#17A398', '#E0203F', '#FFF7F3', '#FF9A3C']
const EACH = 2000                               // slow on purpose: quick flashes can make people ill
type Ask = { requestPermission?: () => Promise<string> }

/** Browsers keep movement from a page on plain http, which is what the Windows program is on Wi-Fi. There a tap does what a wave does. */
export const feels = () => isSecureContext

/** iPhones let a page feel movement only after a tap and a yes; everything else just does. Call from the tap. */
export function askToFeel() {
  void (typeof DeviceMotionEvent === 'undefined' ? undefined : (DeviceMotionEvent as unknown as Ask).requestPermission?.().catch(() => 'denied'))
}

/**
 * The phone as a light stick. Every phone works out the colour from the server's clock, so the whole room
 * changes together without sending anything. Waving the phone, or tapping where it cannot be felt, counts as a cheer.
 */
export function GlowStick({ serverNow, wave, close }: { serverNow: () => number; wave: () => void; close: () => void }) {
  const [step, setStep] = useState(() => Math.floor(serverNow() / EACH))
  const [waves, setWaves] = useState(0)
  const latest = useRef(wave), last = useRef(0), place = useContext(Place)
  useEffect(() => { latest.current = wave })
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const turn = () => { const now = serverNow(); setStep(Math.floor(now / EACH)); t = setTimeout(turn, EACH - (now % EACH) + 5) }
    turn()
    return () => clearTimeout(t)
  }, [serverNow])
  const once = useCallback(() => {
    const now = Date.now()
    if (now - last.current < 350) return
    last.current = now; setWaves((n) => n + 1); latest.current()
  }, [])
  useEffect(() => {
    const feel = (e: DeviceMotionEvent) => { const a = e.acceleration; if (a && Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0) >= 11) once() }
    window.addEventListener('devicemotion', feel)
    return () => window.removeEventListener('devicemotion', feel)
  }, [once])
  const color = COLORS[step % COLORS.length]
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) close() }}>
      <Dialog.Portal container={place}>
        <Dialog.Content className="stick" style={{ background: color }} data-testid="stick" data-color={color} aria-describedby={undefined} onPointerDown={feels() ? undefined : once}>
          <img src="/art/cheer-glow.webp" alt="" />
          <Dialog.Title asChild><h2>{feels() ? copy.cheer.stickOn : copy.cheer.stickTap}</h2></Dialog.Title>
          <p role="status">{waves > 0 && (feels() ? copy.cheer.waved : copy.cheer.tapped)(waves)}</p>
          <button className="btn" onPointerDown={(e) => e.stopPropagation()} onClick={close}>{copy.cheer.stickClose}</button>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
