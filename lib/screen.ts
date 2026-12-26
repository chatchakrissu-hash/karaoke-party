'use client'
import { useEffect, useState } from 'react'

/** Hides the browser's tabs and the taskbar. Browsers allow it only from a click; refused or missing, the page works as before. */
export function fillScreen() {
  if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => {})
}
export function freeScreen() {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
}

/** Is the page using the whole screen, by our button or by F11? */
export function useFilled() {
  const [filled, setFilled] = useState(false)
  useEffect(() => {
    const look = () => setFilled(Boolean(document.fullscreenElement) || matchMedia('(display-mode: fullscreen)').matches)
    look()
    document.addEventListener('fullscreenchange', look); window.addEventListener('resize', look)
    return () => { document.removeEventListener('fullscreenchange', look); window.removeEventListener('resize', look) }
  }, [])
  return filled
}
