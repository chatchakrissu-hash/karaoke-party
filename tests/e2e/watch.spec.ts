import { expect, type Page } from '@playwright/test'
import { book, bookLink, enter, jump, live, openRemote, party, phonePage, remote, start, tab, test, tvPage, useLink, yt } from './support'

const shot = (p: Page, name: string) => (process.env.SHOTS ? p.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null)
const box = async (p: Page, what: string) => { const b = await p.locator(what).first().boundingBox(); if (!b) throw new Error(`no ${what}`); return b }
const plays = (p: Page) => expect.poll(async () => { try { return (await yt(p)).s } catch { return -9 } }, { timeout: 15_000 }).toBe(1)
/** How many seconds this phone's picture is away from the room's screen, both asked at the same moment. */
const apart = async (p: Page, tv: Page) => { const [a, b] = await Promise.all([yt(p), yt(tv)]); return a.t - b.t }
const together = (p: Page, tv: Page, within = 0.8) => expect.poll(async () => Math.abs(await apart(p, tv)), { timeout: 12_000 }).toBeLessThan(within)
/** YouTube allows nothing on top of its player. Asks the page what a finger would hit at nine places on the clip. */
const covered = (p: Page) => p.evaluate(() => {
  const clip = document.querySelector('.watch')!, r = clip.getBoundingClientRect(), hits: string[] = []
  for (const x of [0.02, 0.5, 0.98]) for (const y of [0.03, 0.5, 0.97]) {
    const e = document.elementsFromPoint(r.left + r.width * x, r.top + r.height * y)[0]
    if (!e || (!clip.contains(e) && !e.contains(clip))) hits.push(`${x},${y} ${e?.className ?? 'off the screen'}`)
  }
  return hits
})

/** A phone whose owner asked to see the clip some time before. */
const wantsClip = async (p: Page) => { await p.evaluate(() => localStorage.setItem('karaoke-clip', '1')); await p.reload(); await live(p) }
const see = (p: Page) => p.getByRole('button', { name: 'ดูคลิป', exact: true }).click()

test('P3-WAT-01 anybody can see the clip on their own phone, silent and in step with the screen', async ({ browser }) => {
  const { tv, owner, code, phones: [fon, ton] } = await party(browser, ['ฝน', 'ต้น'])
  await wantsClip(ton)
  await expect(ton.getByTestId('watch')).toBeHidden()                                                   // nobody sings: no empty box, but the player is already here
  await expect.poll(() => ton.evaluate(() => 'fakeYt' in window)).toBe(true)
  await book(fon, 'แพ้ทาง'); await book(ton, 'ฝุ่น')
  await tv.getByRole('button', { name: 'เริ่มร้องเลย' }).click()
  await expect(ton.getByTestId('watch')).toContainText('ฝน')                                            // who is next, before the clip
  await shot(ton, 'watch-0-next')
  await plays(tv)
  for (const p of [owner, fon]) {
    await expect(p.getByTestId('watch')).toHaveCount(0); expect(await p.evaluate(() => 'YT' in window)).toBe(false)      // nobody asked: no clip, and nothing fetched for it
    await see(p)
  }
  for (const p of [owner, fon, ton]) { await plays(p); await together(p, tv); const y = await yt(p); expect(y.v).toBe((await yt(tv)).v); expect(y.quiet).toBe(true) }
  expect((await yt(tv)).quiet).toBe(false)

  for (const t of ['คิวเพลง', 'จองเพลง', 'เชียร์', 'เนื้อร้อง']) { await tab(ton, t); await expect(ton.getByTestId('watch')).toBeVisible() }
  expect((await yt(ton)).s).toBe(1)
  await ton.waitForTimeout(300); await shot(ton, 'watch-1-lyrics')

  await openRemote(owner); await owner.getByRole('dialog').getByRole('button', { name: 'ข้าม 10 วิ' }).click()      // moved by the owner: every picture goes along
  await expect.poll(async () => (await yt(tv)).t).toBeGreaterThan(10)
  expect(await covered(owner)).toEqual([])
  await owner.waitForTimeout(300); await shot(owner, 'watch-2-remote')
  await owner.keyboard.press('Escape')
  for (const p of [owner, ton]) await together(p, tv)

  await remote(owner, 'หยุด')
  for (const p of [tv, ton]) await expect.poll(async () => (await yt(p)).s).toBe(2)
  await remote(owner, 'เล่นต่อ'); await plays(ton); await together(ton, tv)

  await ton.getByTestId('watch').click()                                                               // YouTube pauses under a finger; the room has not stopped
  await plays(ton); await together(ton, tv); expect((await yt(tv)).s).toBe(1)

  await jump(tv, 45); await tv.waitForTimeout(2500)
  const late = await phonePage(browser, `/r/${code}`)                                                   // arriving in the middle of a song
  await enter(late, 'มาช้า', 'เข้าห้อง'); await live(late); await see(late); await plays(late); await together(late, tv)
  expect((await yt(late)).t).toBeGreaterThan(44)

  await jump(tv, 77.6)
  await expect(ton.getByTestId('watch')).toContainText('ร้องจบแล้ว')
  await expect(ton.getByRole('dialog')).toBeVisible(); expect(await covered(ton)).toEqual([])           // the score sheet comes up under it
})

test('P3-WAT-02 a little out of step is caught up smoothly, far out of step in one jump', async ({ browser }) => {
  const { tv, phones: [fon] } = await party(browser, ['ฝน'])
  await wantsClip(fon); await book(fon, 'แพ้ทาง'); await start(tv); await plays(fon); await together(fon, tv, 0.5)
  await fon.waitForTimeout(4000)                                                                        // past the start, when a jump is still allowed
  const nudge = (by: number) => fon.evaluate((by) => { (window as unknown as { fakeYt: { t: number } }).fakeYt.t += by }, by)
  const jumps = (await yt(fon)).jumps
  await nudge(-1.5)
  await expect.poll(async () => (await yt(fon)).rate).toBe(1.25)
  await together(fon, tv, 0.6); await expect.poll(async () => (await yt(fon)).rate).toBe(1)
  expect((await yt(fon)).jumps).toBe(jumps)
  await nudge(-12)
  await expect.poll(async () => (await yt(fon)).jumps).toBe(jumps + 1)
  await together(fon, tv, 0.8)
  await fon.waitForTimeout(3000); expect((await yt(fon)).jumps).toBe(jumps + 1)                          // one, not one after another
})

test('P3-WAT-06 while the screen is still loading, the phones wait instead of singing ahead', async ({ browser }) => {
  const { tv, phones: [fon] } = await party(browser, ['ฝน'])
  await wantsClip(fon); await book(fon, 'แพ้ทาง')
  await tv.evaluate(() => {                                                                             // a slow line at the television
    const y = (window as unknown as { fakeYt: Record<string, unknown> }).fakeYt
    y.loadVideoById = function (this: { v: string; t: number; s: number }, o: { videoId: string }) { this.v = o.videoId; this.t = 0; this.s = 3 }
    y.play0 = y.playVideo; y.playVideo = () => {}
  })
  await tv.getByRole('button', { name: 'เริ่มร้องเลย' }).click()
  await expect(fon.getByTestId('now')).toContainText('กำลังร้อง'); await fon.waitForTimeout(5000)
  const y = await yt(fon)
  expect(y.v).toBe((await yt(tv)).v); expect(y.s).not.toBe(1); expect(y.t).toBeLessThan(0.8)            // loaded and ready, not running
  await expect(fon.getByText('แตะที่คลิปเพื่อเล่น')).toHaveCount(0)
  await tv.evaluate(() => { const y = (window as unknown as { fakeYt: { play0(): void; playVideo(): void } }).fakeYt; y.playVideo = y.play0; y.play0() })
  await plays(fon); await together(fon, tv, 0.8)
  expect((await yt(fon)).jumps).toBeLessThanOrEqual(1)
})

test('P3-WAT-03 no clip until asked, the choice is remembered on that phone only, and sound is off until asked for', async ({ browser }) => {
  const { tv, phones: [fon, ton] } = await party(browser, ['ฝน', 'ต้น'])
  await book(fon, 'แพ้ทาง'); await start(tv)
  const button = ton.getByRole('button', { name: 'ดูคลิป', exact: true })
  for (const width of [320, 360, 390]) {                                                                // the song's name keeps some room beside the button
    await ton.setViewportSize({ width, height: 700 })
    const b = (await button.boundingBox())!, name = await box(ton, '.now .t')
    expect(b.height).toBeGreaterThanOrEqual(44); expect(b.x + b.width).toBeLessThanOrEqual(width); expect(name.width, `${width}`).toBeGreaterThan(100); expect(name.x + name.width).toBeLessThanOrEqual(b.x)
    if (width !== 390) await shot(ton, `watch-3-${width}`)
  }
  await see(ton); await plays(ton)
  await ton.reload(); await live(ton); await plays(ton)                                                 // asked once
  await expect(fon.getByTestId('watch')).toHaveCount(0)                                                 // by this phone alone
  await ton.getByRole('button', { name: 'เปิดเสียงคลิป' }).click()
  await expect.poll(async () => (await yt(ton)).quiet).toBe(false)
  await ton.getByRole('button', { name: 'ปิดเสียงคลิป' }).click()
  await expect.poll(async () => (await yt(ton)).quiet).toBe(true)
  await ton.getByRole('button', { name: 'เปิดเสียงคลิป' }).click()
  for (const n of ['ปิดเสียงคลิป', 'ซ่อนคลิป']) { const b = (await ton.getByRole('button', { name: n }).boundingBox())!; expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44) }
  await ton.getByRole('button', { name: 'ซ่อนคลิป' }).click()
  await expect(ton.getByTestId('watch')).toHaveCount(0)
  await shot(ton, 'watch-3-hidden')
  await ton.reload(); await live(ton)
  await expect(ton.getByTestId('now')).toContainText('กำลังร้อง')
  await expect(ton.getByTestId('watch')).toHaveCount(0)
  await see(ton)
  await plays(ton); await together(ton, tv)
  expect((await yt(ton)).quiet).toBe(true)                                                              // back without sound, so it may start by itself
})

test('P3-WAT-04 the clip leaves room for everything else: short phones, lying down, the light stick', async ({ browser }) => {
  const { tv, owner, phones: [fon] } = await party(browser, ['ฝน'])
  await wantsClip(owner); await wantsClip(fon)
  await book(fon, 'แพ้ทาง'); await start(tv); await plays(owner)
  for (const [width, height] of [[360, 615], [390, 844], [320, 568], [844, 390], [667, 375]] as const) {
    await owner.setViewportSize({ width, height })
    for (const t of ['คิวเพลง', 'จองเพลง', 'เชียร์', 'เนื้อร้อง']) {
      await tab(owner, t); await owner.waitForTimeout(120)
      const size = `${t} ${width}x${height}`, w = await box(owner, '.watch'), n = await box(owner, '.nav'), top = await box(owner, '.now')
      expect(Math.min(w.width, w.height), size).toBeGreaterThanOrEqual(199.5)                           // YouTube's smallest allowed
      expect(w.x >= -0.5 && w.y >= -0.5 && w.x + w.width <= width + 0.5 && w.y + w.height <= height + 0.5, size).toBe(true)
      expect(n.y + n.height, size).toBeLessThanOrEqual(height + 0.5); expect(n.y - top.y - top.height, size).toBeGreaterThan(120)
      expect(await covered(owner), size).toEqual([])
    }
    if (width === 360 || width === 844) await shot(owner, `watch-4-${width}`)
    await tab(owner, 'เพิ่มเติม'); await expect(owner.getByRole('dialog')).toBeVisible(); await owner.waitForTimeout(250)
    expect(await covered(owner), `menu ${width}`).toEqual([])
    if (width === 360 || width === 390) expect(await owner.getByRole('dialog').evaluate((e) => e.scrollHeight - e.clientHeight), `menu ${width}`).toBeLessThanOrEqual(0)      // all of it, clip or no clip
    await owner.keyboard.press('Escape')
  }
  await fon.setViewportSize({ width: 390, height: 844 })
  await tab(fon, 'เชียร์'); await fon.getByRole('button', { name: 'เปิดแท่งไฟ' }).click()
  await expect(fon.getByTestId('watch')).toBeHidden()
  await expect.poll(async () => (await yt(fon)).s).not.toBe(1)                                           // hidden means stopped, too
  await expect.poll(async () => (await box(fon, '.stick')).height).toBeGreaterThan(843)
  await fon.getByRole('button', { name: 'ปิดแท่งไฟ' }).click()
  await plays(fon)
})

test('P3-WAT-05 no signal, then a phone that wants a tap first, then a clip that is not allowed: each says so', async ({ browser }) => {
  const { tv, owner, code, phones: [fon] } = await party(browser, ['ฝน'])
  await wantsClip(fon)
  const bad = await phonePage(browser, '/')
  await bad.evaluate(() => localStorage.setItem('karaoke-clip', '1'))
  let blocked = true
  await bad.route(/youtube\.com\/iframe_api/, (r) => (blocked ? r.abort() : r.fallback()))
  await bad.goto(`/r/${code}`); await enter(bad, 'เน็ตช้า', 'เข้าห้อง'); await live(bad)
  await book(fon, 'แพ้ทาง'); await start(tv)
  await expect(bad.getByTestId('watch')).toContainText('โหลดคลิปไม่ได้')
  await shot(bad, 'watch-5-failed')
  await bad.getByRole('button', { name: 'ลองอีกครั้ง' }).click()                                           // still no signal: it says so again
  await expect(bad.getByTestId('watch')).toContainText('โหลดคลิปไม่ได้')
  blocked = false                                                                                      // and comes back by itself
  await plays(bad); await together(bad, tv)

  await fon.evaluate(() => { const y = (window as unknown as { fakeYt: { s: number; playVideo(): void } }).fakeYt; y.playVideo = () => {}; y.s = -1 })      // an iPhone saving its battery
  await expect(fon.getByText('แตะที่คลิปเพื่อเล่น')).toBeVisible()
  expect(await covered(fon)).toEqual([])
  await fon.evaluate(() => { (window as unknown as { fakeYt: { go(s: number): void } }).fakeYt.go(1) })
  await expect(fon.getByText('แตะที่คลิปเพื่อเล่น')).toHaveCount(0); await together(fon, tv)

  await bookLink(fon, 'https://youtu.be/BLOCKED0000'); await useLink(fon)
  await remote(owner, 'เพลงถัดไป')
  await expect(bad.getByTestId('watch')).toContainText('ดูบนจอหลักแทน')
})

test('P3-TV-09 the screen fetches YouTube\'s player again by itself, when it fails and when it never finishes', async ({ browser }) => {
  const tv = await tvPage(browser)
  let tries = 0
  await tv.route(/youtube\.com\/iframe_api/, (r) => { tries++; return tries === 1 ? r.abort() : tries === 2 ? new Promise(() => {}) : r.fallback() })      // refused, then silence, then fine
  await tv.clock.install()
  await tv.getByRole('button', { name: 'สร้างห้อง', exact: true }).click()
  await expect(tv.getByText('QR นี้ใช้ได้ครั้งเดียว')).toBeVisible()
  await expect(tv.getByText('หลุดจากอินเทอร์เน็ต')).toBeVisible()
  await tv.clock.runFor(4000); await expect.poll(() => tries).toBe(2)
  await tv.clock.runFor(46_000); await tv.clock.runFor(4000); await expect.poll(() => tries).toBe(3)
  await tv.clock.runFor(1000)
  await expect(tv.getByText('หลุดจากอินเทอร์เน็ต')).toHaveCount(0)
  expect(await tv.evaluate(() => 'fakeYt' in window)).toBe(true)
})
