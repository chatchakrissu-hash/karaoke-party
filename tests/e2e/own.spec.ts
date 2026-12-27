import { expect, type Browser, type Page } from '@playwright/test'
import { book, enter, jump, live, phonePage, tab, test, tvPage, yt } from './support'

const UP = { width: 390, height: 844 }, FLAT = { width: 844, height: 390 }
const shot = (p: Page, name: string) => (process.env.SHOTS ? p.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null)
const box = async (p: Page, what: string) => { const b = await p.locator(what).first().boundingBox(); if (!b) throw new Error(`no ${what}`); return b }
const playing = (p: Page) => expect.poll(async () => { try { return (await yt(p)).s } catch { return -9 } }, { timeout: 15_000 }).toBe(1)

/** YouTube allows nothing on top of its player. Asks the page what a finger would hit at nine places on the clip. */
const covered = (p: Page) => p.evaluate(() => {
  const clip = document.querySelector('.clip')!, r = clip.getBoundingClientRect(), hits: string[] = []
  for (const x of [0.02, 0.5, 0.98]) for (const y of [0.03, 0.5, 0.97]) {
    const e = document.elementsFromPoint(r.left + r.width * x, r.top + r.height * y)[0]
    if (!e || (!clip.contains(e) && !e.contains(clip))) hits.push(`${x},${y} ${e?.className ?? 'off the screen'}`)
  }
  return hits
})

/** An owner who made the room on their phone, one friend with a song booked, and no television anywhere. */
async function noTv(browser: Browser) {
  const owner = await phonePage(browser, '/new')
  await owner.setViewportSize(UP)
  await enter(owner, 'โอ๋', 'เปิดห้อง'); await live(owner)
  const code = new URL(owner.url()).pathname.slice(3)
  const fon = await phonePage(browser, `/r/${code}`)
  await enter(fon, 'ฝน', 'เข้าห้อง'); await live(fon)
  await book(fon, 'แพ้ทาง')
  return { owner, fon, code }
}
async function becomeScreen(owner: Page) {
  await owner.getByRole('button', { name: 'ใช้มือถือนี้เป็นจอ' }).click()
  await owner.getByRole('dialog').getByRole('button', { name: 'เปิดหน้าจอ' }).click()
  await expect(owner).toHaveURL(/\/tv$/)
  await expect(owner.getByTestId('code')).toBeVisible()
}

test('P3-OWN-01 the owner\'s phone is the screen: held upright, the clip is on top and the phone\'s pages stay under it', async ({ browser }) => {
  const { owner, fon, code } = await noTv(browser)
  await expect(owner.getByText(/ยังไม่มีจอทีวี เปิด .* แล้วใส่รหัส/)).toBeVisible()
  await expect(fon.getByRole('button', { name: 'ใช้มือถือนี้เป็นจอ' })).toHaveCount(0)              // the owner's choice, not a friend's
  await shot(owner, 'own-0-offer')
  await owner.getByRole('button', { name: 'ใช้มือถือนี้เป็นจอ' }).click()
  await expect(owner.getByRole('dialog').getByText('วางมือถือแนวนอน')).toBeVisible()
  await shot(owner, 'own-1-sheet')
  await owner.keyboard.press('Escape')
  await becomeScreen(owner)
  await expect(owner.getByTestId('code')).toHaveText(code)
  await expect(fon.getByText('รอเจ้าของห้องเปิดจอทีวี')).toHaveCount(0)
  await expect(owner.getByLabel('ค้นหาเพลง')).toBeVisible()
  await owner.waitForTimeout(400); await shot(owner, 'own-2-lobby-up')

  await owner.getByRole('button', { name: 'เริ่มร้องเลย' }).click()
  await playing(owner)
  await expect(fon.getByTestId('now')).toContainText('กำลังร้อง')
  const clip = await box(owner, '.clip'), pages = await box(owner, '.beside'), nav = await box(owner, '.nav')
  expect(clip.width).toBeGreaterThan(389); expect(pages.y).toBeGreaterThanOrEqual(clip.y + clip.height - 1); expect(nav.y + nav.height).toBeLessThanOrEqual(845)

  // booking under the clip: the song goes on, and the sheet stays off the clip
  const before = (await yt(owner)).t
  await owner.getByLabel('ค้นหาเพลง').fill('ฝุ่น')
  await owner.getByRole('button', { name: 'ค้นหา', exact: true }).click()                         // half a screen: the results still come up into it
  await expect(owner.getByLabel('ค้นหาเพลง')).not.toBeFocused()
  await expect(owner.getByTestId('songs').getByRole('listitem').first()).toBeInViewport({ ratio: 1 })
  await owner.waitForTimeout(600); await shot(owner, 'own-3-found-up')
  await owner.getByRole('button', { name: 'จองเพลง ฝุ่น', exact: true }).first().click()
  await expect(owner.getByRole('dialog')).toBeVisible()
  await owner.waitForTimeout(400); await shot(owner, 'own-3-book-up')
  expect(await covered(owner)).toEqual([])
  expect((await box(owner, '.sheet')).y).toBeGreaterThanOrEqual(pages.y)
  await owner.getByRole('button', { name: 'จองเพลงนี้' }).click()
  await tab(fon, 'คิวเพลง'); await expect(fon.getByTestId('queue')).toContainText('โอ๋')
  await tab(owner, 'เนื้อร้อง'); await expect(owner.getByTestId('lines')).toBeVisible()
  await shot(owner, 'own-4-lyrics-up')
  const after = await yt(owner)
  expect(after.s).toBe(1); expect(after.t).toBeGreaterThan(before)

  // from the top of the pages: pause, for everyone
  await owner.getByRole('button', { name: 'ควบคุมเพลงที่กำลังเล่น' }).click()
  await owner.getByRole('dialog').getByRole('button', { name: 'หยุด', exact: true }).click()
  await expect.poll(async () => (await yt(owner)).s).toBe(2)
  await expect(fon.getByTestId('now')).toContainText('หยุดชั่วคราว')
})

test('P3-OWN-02 lying down: the clip fills the screen, the menu opens beside it, and turning the phone keeps the song', async ({ browser }) => {
  const { owner, fon } = await noTv(browser)
  await becomeScreen(owner)
  await owner.setViewportSize(FLAT)
  await expect(owner.locator('.beside')).toHaveCount(0)
  await owner.waitForTimeout(300); await shot(owner, 'own-5-lobby-flat')
  await owner.getByRole('button', { name: 'เริ่มร้องเลย' }).click()
  await playing(owner); await jump(owner, 20)
  await expect.poll(async () => Math.round((await box(owner, '.clip')).height)).toBe(390)
  await shot(owner, 'own-6-sing-flat')
  for (const size of [FLAT, { width: 667, height: 375 }, { width: 932, height: 430 }]) {
    await owner.setViewportSize(size)
    await expect.poll(async () => { const c = await box(owner, '.clip'), r = await box(owner, '.rail'); return c.x >= -0.5 && c.x + c.width <= r.x + 0.5 && c.height <= size.height + 0.5 && r.x + r.width <= size.width + 0.5 }, { message: `${size.width}` }).toBe(true)
  }
  await owner.setViewportSize(FLAT)

  const rail = owner.getByRole('group', { name: 'ปุ่มข้างจอ' })
  for (const b of await rail.getByRole('button').all()) { const r = await b.boundingBox(); expect(Math.min(r!.width, r!.height)).toBeGreaterThanOrEqual(44) }
  await rail.getByRole('button', { name: 'เมนู', exact: true }).click()
  await expect(owner.getByLabel('ค้นหาเพลง')).toBeVisible()
  await owner.waitForTimeout(600); await shot(owner, 'own-7-menu-flat')
  const clip = await box(owner, '.clip'), pages = await box(owner, '.beside')
  expect(clip.x + clip.width).toBeLessThanOrEqual(pages.x + 0.5); expect(clip.width).toBeGreaterThan(300)
  await book(owner, 'ฝุ่น')
  await tab(owner, 'เพิ่มเติม'); await owner.waitForTimeout(300); await shot(owner, 'own-8-more-flat')
  expect(await covered(owner)).toEqual([])
  await owner.keyboard.press('Escape')
  await expect(owner.getByRole('dialog')).toHaveCount(0)
  await rail.getByRole('button', { name: 'ปิดเมนู' }).click()
  await expect.poll(async () => Math.round((await box(owner, '.clip')).height)).toBe(390)             // Escape closed the sheet, it did not make the clip smaller

  await owner.setViewportSize(UP); await expect(owner.getByRole('navigation')).toBeVisible()
  await owner.setViewportSize(FLAT); await expect(owner.getByRole('navigation')).toHaveCount(0)
  const s = await yt(owner)
  expect(s.s).toBe(1); expect(s.t).toBeGreaterThan(20)                                                  // the same player all along

  await rail.getByRole('button', { name: 'หยุด' }).click()
  await expect.poll(async () => (await yt(owner)).s).toBe(2)
  await expect(fon.getByTestId('now')).toContainText('หยุดชั่วคราว')
  await owner.waitForTimeout(500); await shot(owner, 'own-9-paused-flat')
  await rail.getByRole('button', { name: 'เล่นต่อ' }).click(); await playing(owner)
})

test('P3-OWN-03 the owner can still score: the question comes up beside the stage and leaves with the song', async ({ browser }) => {
  const { owner, fon } = await noTv(browser)
  await book(fon, 'ฝุ่น')
  await becomeScreen(owner); await owner.setViewportSize(FLAT)
  await owner.getByRole('button', { name: 'เริ่มร้องเลย' }).click(); await playing(owner)
  await jump(owner, 77.5)
  const ask = owner.getByRole('dialog')
  await expect(ask.getByRole('heading', { name: 'ให้คะแนนฝน' })).toBeVisible()
  await owner.waitForTimeout(400); await shot(owner, 'own-10-vote-flat')
  for (const n of [/นักร้องตัวจริง/, /เพราะมาก/, /กำลังดี/, /ใจมาเต็ม/]) await expect(ask.getByRole('button', { name: n })).toBeInViewport({ ratio: 1 })      // no scrolling with fifteen seconds to answer
  await ask.getByRole('button', { name: /เพราะมาก/ }).click()
  await expect(owner.getByTestId('score')).toHaveText('90')
  await playing(owner)                                                                                  // on to the next song by itself
  await expect(owner.locator('.beside')).toHaveCount(0)
})

test('P3-OWN-04 pressing back by accident: one press returns to the screen, and the song goes on from there', async ({ browser }) => {
  const { owner, code } = await noTv(browser)
  await becomeScreen(owner)
  await owner.getByRole('button', { name: 'เริ่มร้องเลย' }).click(); await playing(owner)
  await jump(owner, 40); await owner.waitForTimeout(2600)                                               // long enough to have been reported
  await owner.goBack()
  await expect(owner).toHaveURL(new RegExp(`/r/${code}$`))
  const back = owner.getByRole('button', { name: 'กลับไปหน้าจอ' })
  await expect(back).toBeVisible(); await shot(owner, 'own-11-back')
  await back.click()
  await playing(owner)
  expect((await yt(owner)).t).toBeGreaterThan(38)
})

test('P3-OWN-05 moving between a television and the owner\'s phone, both ways', async ({ browser }) => {
  const { owner, fon, code } = await noTv(browser)
  const tv = await tvPage(browser)
  const attach = async () => { await tv.getByRole('textbox', { name: 'รหัสห้อง' }).fill(code); await tv.getByRole('button', { name: 'เปิดจอทีวี' }).click(); await expect(tv.getByTestId('code')).toHaveText(code) }
  await attach()
  await expect(owner.getByText('ยังไม่มีจอทีวี')).toHaveCount(0)
  await tab(owner, 'เพิ่มเติม'); await owner.getByRole('button', { name: 'เปลี่ยนจอทีวี' }).click()
  await owner.getByRole('dialog').getByRole('button', { name: 'ใช้มือถือนี้เป็นจอ' }).click()
  await expect(owner.getByText('จอที่เปิดอยู่จะกลับหน้าแรก')).toBeVisible()
  await owner.getByRole('button', { name: 'เปิดหน้าจอ' }).click()
  await expect(owner.getByTestId('code')).toHaveText(code)
  await expect(tv.getByRole('button', { name: 'สร้างห้อง', exact: true })).toBeVisible()                // the television let go

  await tab(owner, 'เพิ่มเติม'); await owner.getByRole('button', { name: 'เลิกใช้เป็นจอ' }).click()
  await shot(owner, 'own-12-stop')
  await owner.getByRole('dialog').getByRole('button', { name: 'เลิกใช้เป็นจอ' }).click()
  await expect(owner).toHaveURL(new RegExp(`/r/${code}$`))                                              // a phone again, still in the room, still the owner
  await expect(owner.getByText('ยังไม่มีจอทีวี')).toBeVisible()
  await expect(fon.getByText('รอเจ้าของห้องเปิดจอทีวี')).toBeVisible()
  await attach()
  await expect(owner.getByRole('button', { name: 'กลับไปหน้าจอ' })).toHaveCount(0)                       // the television is the screen now
})

test('P3-OWN-07 a phone that wants a tap first says where, and one that left for another app plays on', async ({ browser }) => {
  const { owner, fon } = await noTv(browser)
  await becomeScreen(owner); await owner.waitForFunction(() => 'fakeYt' in window)
  await owner.evaluate(() => {                                                                          // an iPhone: loads, does not play, ignores the page's own play
    const y = (window as unknown as { fakeYt: Record<string, unknown> }).fakeYt
    y.loadVideoById = function (this: { v: string; t: number; s: number }, o: { videoId: string }) { this.v = o.videoId; this.t = 0; this.s = -1 }
    y.play0 = y.playVideo; y.playVideo = () => {}
  })
  await owner.getByRole('button', { name: 'เริ่มร้องเลย' }).click()
  const hint = owner.getByRole('button', { name: 'แตะที่คลิปเพื่อเล่น' })
  await expect(hint).toBeVisible({ timeout: 15_000 })
  for (const [name, size] of [['up', UP], ['flat', FLAT], ['small', { width: 667, height: 375 }]] as const) {
    await owner.setViewportSize(size); await owner.waitForTimeout(500)
    await shot(owner, 'own-13-tap-' + name)
    await expect(hint).toBeInViewport({ ratio: 1 })
    expect(await covered(owner), name).toEqual([])
    const h = await box(owner, '.tapclip'), c = await box(owner, '.clip')
    expect(c.width, name).toBeGreaterThan(size.width * 0.75)                                            // the clip itself is the target: as large as it can be
    for (const b of await owner.locator('.rail button:visible').all()) { const r = (await b.boundingBox())!; expect(r.y >= h.y + h.height || r.x >= h.x + h.width || r.y + r.height <= h.y, name).toBe(true) }
  }
  await owner.evaluate(() => { const y = (window as unknown as { fakeYt: { go(s: number): void; play0(): void; playVideo(): void } }).fakeYt; y.playVideo = y.play0; y.go(1) })      // the finger on the clip
  await expect(hint).toHaveCount(0); await playing(owner)
  await expect(fon.getByTestId('now')).toContainText('กำลังร้อง')

  const front = (on: boolean) => owner.evaluate((on) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => !on }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (on ? 'visible' : 'hidden') })
    if (!on) (window as unknown as { fakeYt: { go(s: number): void } }).fakeYt.go(2)                     // the phone stops the clip by itself
    document.dispatchEvent(new Event('visibilitychange'))
  }, on)
  await front(false); expect((await yt(owner)).s).toBe(2)
  await front(true); await playing(owner)
  await owner.getByRole('group', { name: 'ปุ่มข้างจอ' }).getByRole('button', { name: 'หยุด' }).click()
  await expect.poll(async () => (await yt(owner)).s).toBe(2)
  await expect(fon.getByTestId('now')).toContainText('หยุดชั่วคราว')
  await front(false); await front(true); await owner.waitForTimeout(400)
  expect((await yt(owner)).s).toBe(2)                                                                   // someone paused it on purpose: it stays paused
})

test('P3-OWN-06 no signal while opening: it says so, and the same press works afterwards', async ({ browser }) => {
  const { owner } = await noTv(browser)
  await owner.route('**/rpc/attach_tv', (r) => r.abort())
  await owner.getByRole('button', { name: 'ใช้มือถือนี้เป็นจอ' }).click()
  const open = owner.getByRole('dialog').getByRole('button', { name: 'เปิดหน้าจอ' })
  await open.click()
  await expect(owner.getByText('เชื่อมต่อไม่ได้')).toBeVisible()
  await owner.unroute('**/rpc/attach_tv')
  await open.click()
  await expect(owner.getByTestId('code')).toBeVisible()
})
