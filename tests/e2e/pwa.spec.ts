import { expect, test, type Page } from '@playwright/test'
import { live, party, tab } from './support'

test.use({ serviceWorkers: 'allow' })
const phone = { viewport: { width: 390, height: 800 } }
type W = Window & { asked?: number }

/** What Chrome does when it is willing to install the site: an event that can be used once. */
const offer = (p: Page, outcome: 'accepted' | 'dismissed') => p.evaluate((outcome) => {
  const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => { const w = window as W; w.asked = (w.asked ?? 0) + 1 }, userChoice: Promise.resolve({ outcome }) })
  window.dispatchEvent(e)
}, outcome)

test('P2-APP-01 Chrome accepts the site as an app, and every picture it asks for is there', async ({ browser, request }) => {
  const context = await browser.newContext(phone), page = await context.newPage()
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  const cdp = await context.newCDPSession(page)
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  expect(installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito')).toEqual([])            // tests always run in a private window
  const m = (await (await request.get('/manifest.webmanifest')).json()) as { display: string; start_url: string; icons: Pic[]; screenshots: Pic[] }
  type Pic = { src: string; sizes: string; purpose?: string }
  expect(m.display).toBe('standalone'); expect(m.icons.some((i) => i.purpose === 'maskable')).toBe(true)
  for (const i of [...m.icons, ...m.screenshots]) {
    const size = await page.evaluate((src) => new Promise<string>((done) => { const p = new Image(); p.onload = () => done(`${p.naturalWidth}x${p.naturalHeight}`); p.onerror = () => done('missing'); p.src = src }), i.src)
    expect(size, i.src).toBe(i.sizes)
  }
  expect((await request.get('/sw.js')).headers()['cache-control']).toContain('no-cache')
})

test('P2-APP-01 without internet there is a page in Thai, and it comes back by itself', async ({ browser }) => {
  const context = await browser.newContext(phone), page = await context.newPage()
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)
  expect(await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat().sort())).toEqual(['/art/empty-stage.webp', '/offline.html'])      // nothing else is kept, so nothing can go stale
  await context.setOffline(true)
  await page.goto('/new')
  await expect(page.getByRole('heading', { name: 'ไม่มีอินเทอร์เน็ต' })).toBeVisible()
  expect(await page.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0)
  await context.setOffline(false)
  await expect(page.getByLabel('ชื่อเล่นของคุณ')).toBeVisible()
})

test('P2-APP-01 the install button: offered, refused, accepted, and in the room\'s menu too', async ({ browser }) => {
  const { owner } = await party(browser)
  await tab(owner, 'เพิ่มเติม')
  await owner.getByRole('button', { name: 'ติดตั้งแอป' }).click()                                              // nothing offered: say how
  await expect(owner.getByText('กดเมนู 3 จุดของเบราว์เซอร์')).toBeVisible()
  await expect(owner.getByRole('dialog')).toHaveCount(1)                                                           // in place of the menu, not on top of it
  if (process.env.SHOTS) await owner.screenshot({ path: `${process.env.SHOTS}/steps.png` })
  await owner.getByRole('button', { name: 'เข้าใจแล้ว' }).click()
  await offer(owner, 'dismissed')
  await owner.getByRole('button', { name: 'ติดตั้งแอป' }).click()
  expect(await owner.evaluate(() => (window as W).asked)).toBe(1)
  await expect(owner.getByText('กดเมนู 3 จุดของเบราว์เซอร์')).toHaveCount(0)
  await owner.getByRole('button', { name: 'ติดตั้งแอป' }).click()                                              // the offer is used up: back to how
  await expect(owner.getByText('กดเมนู 3 จุดของเบราว์เซอร์')).toBeVisible()
  await owner.keyboard.press('Escape'); await owner.keyboard.press('Escape')
  await live(owner)

  await owner.goto('/')
  const go = owner.getByRole('button', { name: 'ติดตั้ง', exact: true })
  await expect(go).toBeVisible()
  await offer(owner, 'accepted'); await go.click()
  await owner.evaluate(() => window.dispatchEvent(new Event('appinstalled')))
  await expect(go).toHaveCount(0)
})

test('P2-APP-01 iPhone and LINE are told their own way', async ({ browser }) => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
  for (const [userAgent, says] of [[iphone, 'เลือก "เพิ่มไปยังหน้าจอโฮม"'], [iphone + ' Line/14.19.1', 'เลือกเปิดในเบราว์เซอร์ (Chrome หรือ Safari)']] as const) {
    const page = await (await browser.newContext({ ...phone, userAgent })).newPage()
    await page.goto('/')
    await page.getByRole('button', { name: 'ติดตั้ง', exact: true }).click()
    await expect(page.getByRole('dialog').getByText(says)).toBeVisible()
  }
})
