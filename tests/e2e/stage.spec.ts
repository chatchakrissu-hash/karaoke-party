import { expect, type Page } from '@playwright/test'
import { book, enter, heard, jump, listen, live, openRemote, party, phonePage, remote, start, tab, test, tvPage, yt } from './support'

const box = async (tv: Page) => { const b = await tv.locator('.clip').boundingBox(); return b && { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } }

test('P3-TV-07 the clip is the whole screen while singing, and the stage returns when it is not', async ({ browser }) => {
  const { tv, owner, phones: [fon] } = await party(browser, ['ฝน'])
  expect(await tv.evaluate(() => document.fullscreenElement === document.documentElement)).toBe(true)     // from the click on "create", without being asked again
  await expect(tv.getByRole('button', { name: 'เต็มจอ' })).toHaveCount(0)
  await book(fon, 'แพ้ทาง'); await start(tv)
  const { w, h } = await tv.evaluate(() => ({ w: innerWidth, h: innerHeight })), width = Math.min(w, (h * 16) / 9)
  await expect.poll(async () => (await box(tv))?.w).toBe(Math.round(width))
  expect((await box(tv))?.h).toBe(Math.round((width * 9) / 16))
  await expect(tv.getByTestId('upnext')).toHaveCount(0)

  await remote(owner, 'หยุด')
  await expect(tv.getByTestId('upnext')).toBeVisible()                              // paused: queue and QR code are back
  await expect(tv.getByText('สแกนจองเพลง')).toBeVisible()
  await expect.poll(async () => (await box(tv))?.w).toBe(Math.round(width * 0.66))
  await remote(owner, 'เล่นต่อ')
  await expect.poll(async () => (await box(tv))?.w).toBe(Math.round(width))

  await tv.evaluate(() => document.exitFullscreen())
  await remote(owner, 'หยุด')
  await tv.getByRole('button', { name: 'เต็มจอ' }).click()
  await expect.poll(() => tv.evaluate(() => Boolean(document.fullscreenElement))).toBe(true)
})

test('P3-TV-08 the full clip can be made smaller: a press on it, Esc, or the owner\'s phone', async ({ browser }) => {
  const { tv, owner, phones: [fon] } = await party(browser, ['ฝน'])
  await book(fon, 'แพ้ทาง'); await book(fon, 'ฝุ่น'); await start(tv); await jump(tv, 20)
  const width = await tv.locator('.tv').evaluate((e) => e.getBoundingClientRect().width)
  const wide = () => expect.poll(async () => (await box(tv))?.w).toBe(Math.round(width)), small = () => expect.poll(async () => (await box(tv))?.w).toBe(Math.round(width * 0.66))
  const playing = async () => { await expect.poll(async () => (await yt(tv)).s).toBe(1); await expect(fon.getByTestId('now')).toContainText('กำลังร้อง') }
  await wide()
  await tv.mouse.click(400, 300)                                                     // on the clip itself
  await small(); await playing()                                                     // smaller, and the song did not stop
  await expect(tv.getByTestId('upnext')).toContainText('ฝุ่น')
  await expect(tv.getByText('สแกนจองเพลง').first()).toBeVisible()
  await tv.mouse.click(400, 300); await wide(); await playing()                      // the same press again
  await tv.keyboard.press('Escape'); await small()
  await tv.reload()                                                                  // the room remembers
  await expect.poll(async () => { try { return (await yt(tv)).s } catch { return -9 } }).toBe(1)
  await small()
  await tv.getByRole('button', { name: 'เต็มจอ' }).click()
  await expect.poll(async () => { const b = await box(tv); return b && b.x === 0 && b.w > width * 0.9 }).toBe(true)
  await expect(tv.getByTestId('upnext')).toHaveCount(0)
  await openRemote(owner); await owner.getByRole('button', { name: 'ย่อคลิปบนทีวี' }).click()
  await expect(tv.getByTestId('upnext')).toBeVisible()
  await owner.getByRole('button', { name: 'คลิปเต็มจอทีวี' }).click()
  await expect(tv.getByTestId('upnext')).toHaveCount(0); await playing()
})

test('P5-CHR-02 a cheer makes a sound and fills the sides, and never touches the clip', async ({ browser }) => {
  const { tv, phones: [fon, ton] } = await party(browser, ['ฝน', 'ต้น'])
  await tv.emulateMedia({ reducedMotion: 'no-preference' })
  await listen(tv)
  await book(fon, 'แพ้ทาง'); await start(tv)
  await expect.poll(async () => (await box(tv))?.x).toBe(0)
  await tab(ton, 'เชียร์')
  const seconds = { คล้องมาลัย: 2.4, ปรบมือ: 2, กรี๊ด: 1.9, ส่งหัวใจ: 1.8, จุดพลุ: 2.4 }
  for (const c of Object.keys(seconds)) {
    await ton.getByRole('button', { name: c }).click()
    await expect(tv.getByTestId('cheers')).toContainText(`ต้น ${c}`)
    expect(await tv.locator('.wing .fx').count(), c).toBeGreaterThan(5)               // each one throws something into the air, at once
    await ton.waitForTimeout(550)
  }
  expect(await heard(tv)).toEqual(Object.values(seconds))
  const width = await tv.locator('.tv').evaluate((e) => e.getBoundingClientRect().width)
  await expect.poll(async () => (await box(tv))?.w).toBe(Math.round(width * 0.74))
  const over = await tv.evaluate(() => {                                             // YouTube allows nothing on top of its player
    const c = document.querySelector('.clip')!.getBoundingClientRect(), hits: string[] = []
    for (const e of document.querySelectorAll('.wing, .band')) { const r = e.getBoundingClientRect(); if (r.left < c.right - 1 && r.right > c.left + 1 && r.top < c.bottom - 1 && r.bottom > c.top + 1) hits.push(e.className) }
    return { hits, pieces: document.querySelectorAll('.wing .fx').length, cut: [...document.querySelectorAll('.wing')].every((e) => getComputedStyle(e).overflow === 'hidden') }
  })
  expect(over.hits).toEqual([]); expect(over.cut).toBe(true); expect(over.pieces).toBeGreaterThan(5)
  await expect.poll(async () => (await box(tv))?.w, { timeout: 12_000 }).toBe(Math.round(width))          // quiet again: the whole screen again
  expect((await yt(tv)).s).toBe(1)
})

test('P5-VOT-02 singing alone: both screens say why nobody can score', async ({ browser }) => {
  const { tv, owner } = await party(browser)
  await book(owner, 'แพ้ทาง'); await book(owner, 'ฝุ่น'); await start(tv)
  await jump(tv, 77.5)
  await expect(tv.getByRole('heading', { name: 'ยังไม่มีเพื่อนให้คะแนน' })).toBeVisible()
  await expect(tv.locator('.scorecard').getByText('สแกนจองเพลง')).toBeVisible()
  await expect(owner.getByText('เพลงถัดไปเป็นของคุณ')).toBeVisible()
  await expect(tv.getByTestId('nextup')).toHaveText('โอ๋', { timeout: 12_000 })
  await expect.poll(async () => (await yt(tv)).s).toBe(1)
  await jump(tv, 77.5)
  await expect(owner.getByText('ให้คะแนนได้เมื่อมีเพื่อนในห้อง')).toBeVisible()
})

test('P2-ROOM-21 back on the home page by accident: one tap returns to the room', async ({ browser }) => {
  const { tv, owner, code, phones: [fon] } = await party(browser, ['ฝน'])
  await fon.goto('/')
  await expect(fon.getByRole('heading', { name: 'ห้องที่เคยเข้า' })).toBeVisible()
  await expect(fon.getByText('อยู่ในห้อง 2 คน')).toBeVisible()
  const back = fon.getByRole('button', { name: `กลับเข้าห้อง ${code}` })
  expect((await back.boundingBox())?.height).toBeGreaterThanOrEqual(44)
  if (process.env.SHOTS) await fon.screenshot({ path: `${process.env.SHOTS}/mine.png` })
  await back.click()
  await live(fon)                                                                    // straight in: no name, no QR code
  await expect(fon.getByTestId('now')).toContainText(code)
  await owner.goto('/')
  await expect(owner.getByText('คุณเป็นเจ้าของห้อง · อยู่ในห้อง 2 คน')).toBeVisible()

  await tv.goto('/')                                                                 // the same on the machine at the TV
  await tv.getByRole('button', { name: `กลับไปจอห้อง ${code}` }).click()
  await expect(tv.getByTestId('code')).toHaveText(code)

  await fon.goto('/')
  await owner.getByRole('button', { name: `กลับเข้าห้อง ${code}` }).click()
  await tab(owner, 'เพิ่มเติม'); await owner.getByRole('button', { name: 'ปิดห้อง' }).click(); await owner.getByRole('button', { name: 'ปิดห้อง' }).click()
  await expect(owner.getByText('ห้องนี้ปิดแล้ว')).toBeVisible()
  await fon.reload()
  await expect(fon.getByRole('button', { name: 'เข้าร่วมห้อง' })).toBeEnabled()
  await expect(fon.getByText('ห้องที่เคยเข้า')).toHaveCount(0)                         // a closed room is not offered
})

test('P2-ROOM-22 a first visit asks the server nothing, a failed question can be asked again', async ({ browser }) => {
  const { code } = await party(browser)
  const fon = await phonePage(browser, '/')
  const asked: string[] = []
  fon.on('request', (r) => { if (/\/(auth|rest)\/v1\//.test(r.url())) asked.push(r.url()) })
  await fon.reload()
  await expect(fon.getByRole('button', { name: 'เข้าร่วมห้อง' })).toBeEnabled()
  await fon.getByRole('button', { name: 'เข้าร่วมห้อง' }).click()
  await expect(fon.getByText('พิมพ์รหัส 6 ตัวก่อน')).toBeVisible()                      // not "no such room" when nothing was typed
  expect(asked).toEqual([])
  await fon.goto(`/r/${code}`); await enter(fon, 'ฝน', 'เข้าห้อง'); await live(fon)
  await fon.route('**/rpc/my_rooms', (r) => r.abort())
  await fon.goto('/')
  await expect(fon.getByText('เชื่อมต่อไม่ได้')).toBeVisible()
  await fon.unroute('**/rpc/my_rooms')
  await fon.getByRole('button', { name: 'ลองอีกครั้ง' }).click()
  await expect(fon.getByRole('button', { name: `กลับเข้าห้อง ${code}` })).toBeVisible()
  const other = await tvPage(browser)
  await expect(other.getByRole('button', { name: /กลับไปจอ/ })).toHaveCount(0)
})
