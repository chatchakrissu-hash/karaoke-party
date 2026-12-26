/** What this browser can do about putting the app on the home screen. Kept free of React and the page, so it can be tested. */
export type View = 'installed' | 'offer' | 'ios' | 'in-app' | 'browser'

export function installView(on: { ua: string; standalone: boolean; touchMac: boolean; offered: boolean }): View {
  if (on.standalone) return 'installed'
  if (/\bLine\/|FBAN|FBAV|Instagram/i.test(on.ua)) return 'in-app'            // the browser inside LINE or Facebook cannot install anything
  if (/iPad|iPhone|iPod/.test(on.ua) || on.touchMac) return 'ios'             // never offers by itself; people do it from the share menu
  return on.offered ? 'offer' : 'browser'
}
