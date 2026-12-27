'use client'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { inProgram } from '@/lib/address'
import { copy } from '@/lib/copy'
import { installView, type View } from '@/lib/install'
import { Sheet } from './sheet'

type Offer = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

// The browser makes its offer once, early, whether or not a button is on the page yet. So it is caught here,
// when the script loads, and kept until someone presses.
let offer: Offer | null = null, done = false
const watchers = new Set<() => void>()
const tell = () => watchers.forEach((w) => w())
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e as Offer; tell() })
  window.addEventListener('appinstalled', () => { offer = null; done = true; tell() })
}
const watch = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w) } }
const look = (): View => installView({
  ua: navigator.userAgent, offered: offer !== null,
  standalone: done || matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true,
  touchMac: navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1,
})

/** null until the page knows where it is running. Always null in the Windows program: its address does not outlive the party, so an icon for it would soon lead nowhere. */
export function useInstall() {
  const view = useSyncExternalStore<View | null>(watch, inProgram ? () => null : look, () => null)
  const [asking, setAsking] = useState(false)
  const start = async () => {
    const o = offer
    if (view !== 'offer' || !o) return setAsking(true)
    offer = null                                               // it can be used only once, whatever the answer
    await o.prompt()
    if ((await o.userChoice).outcome === 'dismissed') tell()
  }
  return { view, start, steps: asking && view && view !== 'installed' && view !== 'offer' ? <Steps view={view} close={() => setAsking(false)} /> : null }
}

function Steps({ view, close }: { view: 'ios' | 'in-app' | 'browser'; close: () => void }) {
  return (
    <Sheet title={copy.install.title} line={copy.install.why} onClose={close}>
      <ol className="steps">{copy.install.steps[view].map((s) => <li key={s}>{s}</li>)}</ol>
      {view === 'ios' && <p className="sub mb-3">{copy.install.iosNote}</p>}
      <button className="btn" onClick={close}>{copy.install.ok}</button>
    </Sheet>
  )
}

/** On the phone's home page. Gone once the app is installed. */
export function InstallCard() {
  const { view, start, steps } = useInstall()
  if (!view || view === 'installed') return null
  return (
    <section className="install" aria-labelledby="install">
      <img src="/art/icon-192.png" alt="" />
      <div className="g"><h2 id="install">{copy.install.title}</h2><p>{copy.install.why}</p></div>
      <button className="sm" onClick={start}>{copy.install.go}</button>
      {steps}
    </section>
  )
}

/** Lives in the layout: every page of the site keeps the app installable. */
export function ServiceWorker() {
  useEffect(() => { if (!inProgram) navigator.serviceWorker?.register('/sw.js').catch((e: unknown) => console.warn('[karaoke] service worker', e)) }, [])
  return null
}
