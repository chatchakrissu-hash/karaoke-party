'use client'
import { useEffect, useState, useSyncExternalStore } from 'react'

const KEPT = 'karaoke-tv-room'
/** The room this browser is the screen of. `code` and `tv` (its id as a screen) are there when it is also the owner's own phone. */
export type Kept = { id: string; claim: string; code?: string; tv?: string }
export const keptScreen = () => JSON.parse(localStorage.getItem(KEPT) ?? 'null') as Kept | null
export const keepScreen = (k: Kept | null) => { if (k) localStorage.setItem(KEPT, JSON.stringify(k)); else localStorage.removeItem(KEPT) }

/**
 * Hides the browser's tabs and the taskbar. Browsers allow it only from a click; refused or missing, the page works as before.
 * `flat` also lays the picture on its side, for a phone that is the screen: Android does it, an iPhone waits to be turned by hand.
 */
export function fillScreen(flat = false) {
  const lay = () => { if (flat) void (screen.orientation as unknown as { lock?: (to: string) => Promise<void> } | undefined)?.lock?.('landscape').catch(() => {}) }
  if (document.fullscreenElement) lay()
  else void document.documentElement.requestFullscreen?.().then(lay).catch(() => {})
}
export function freeScreen() {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
}

/** Is the page using the whole screen, by our button or by F11? Also yes where a page can never ask for it (iPhone): there is nothing to offer. */
export function useFilled() {
  const [filled, setFilled] = useState(false)
  useEffect(() => {
    const look = () => setFilled(!document.fullscreenEnabled || Boolean(document.fullscreenElement) || matchMedia('(display-mode: fullscreen)').matches)
    look()
    document.addEventListener('fullscreenchange', look); window.addEventListener('resize', look)
    return () => { document.removeEventListener('fullscreenchange', look); window.removeEventListener('resize', look) }
  }, [])
  return filled
}

const upright = () => matchMedia('(orientation: portrait)')
const turned = (tell: () => void) => { const m = upright(); m.addEventListener('change', tell); return () => m.removeEventListener('change', tell) }
/** Is the page taller than it is wide, like a phone held upright? The styles ask the same question. */
export const useTall = () => useSyncExternalStore(turned, () => upright().matches, () => false)
