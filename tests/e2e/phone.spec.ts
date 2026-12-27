import { expect, type Page } from '@playwright/test'
import { book, jump, openRemote, party, remote, start, tab, test, yt } from './support'

/** Playwright scrolls to whatever it clicks, so a menu pushed off the screen still "works" in a test. This looks where it really is. */
const onScreen = (p: Page) => p.evaluate(() => {
  const inside = (s: string) => { const r = document.querySelector(s)!.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight + 0.5 }
  return inside('.now') && inside('.nav')
})

test('P4-LYR-04 the menu stays on the screen on every page, however long the lyrics are', async ({ browser }) => {
  const { tv, phones: [fon] } = await party(browser, ['ฝน'])
  await fon.setViewportSize({ width: 360, height: 615 })                             // a phone with the browser's own bars showing
  await book(fon, 'แพ้ทาง'); await start(tv); await jump(tv, 40)
  for (const t of ['เนื้อร้อง', 'คิวเพลง', 'จองเพลง', 'เชียร์', 'เนื้อร้อง']) {
    await fon.evaluate((name) => { [...document.querySelectorAll<HTMLButtonElement>('.nav button')].find((b) => (b.textContent || b.ariaLabel) === name)?.click() }, t)
    if (t === 'เนื้อร้อง') await expect.poll(async () => Number(await fon.getByTestId('lines').getAttribute('data-line'))).toBeGreaterThan(5)
    expect(await onScreen(fon), t).toBe(true)
  }
  const lines = await fon.getByTestId('lines').evaluate((e) => ({ seen: e.clientHeight, all: e.scrollHeight }))
  expect(lines.all).toBeGreaterThan(lines.seen * 1.5)                                // the lyrics scroll, not the page
  await expect(fon.getByRole('button', { name: 'จับเวลา' })).toBeInViewport({ ratio: 1 })
  expect((await yt(tv)).s).toBe(1)
})

test('P2-APP-02 empty pages fit a short phone: nothing under the menu, nothing to scroll', async ({ browser }) => {
  const { owner, phones: [fon] } = await party(browser, ['ฝน'])
  for (const p of [owner, fon]) for (const [width, height] of [[360, 615], [390, 844], [320, 500]] as const) {
    await p.setViewportSize({ width, height })
    for (const t of ['คิวเพลง', 'เนื้อร้อง']) {
      await tab(p, t)
      await expect(p.getByRole('button', { name: 'จองเพลง', exact: true }).first()).toBeVisible()
      const m = await p.evaluate(() => {
        const page = document.querySelector('.page')!, e = page.querySelector('.empty')!, r = (s: Element) => s.getBoundingClientRect()
        return { extra: page.scrollHeight - page.clientHeight, gap: r(document.querySelector('.fab')!).top - r(e.querySelector('.btn')!).bottom, img: r(e.querySelector('img')!).height }
      })
      if (height > 500) { expect(m.extra, `${t} ${width}x${height}`).toBeLessThanOrEqual(0); expect(m.gap, `${t} ${width}x${height}`).toBeGreaterThanOrEqual(0) }
      expect(m.img).toBeGreaterThanOrEqual(50); expect(m.img).toBeLessThanOrEqual(171)
    }
  }
})

test('P4-LYR-05 the colour runs through the line being sung, and waits while the song is paused', async ({ browser }) => {
  const { tv, owner, phones: [fon] } = await party(browser, ['ฝน'])
  await book(fon, 'แพ้ทาง'); await start(tv); await jump(tv, 40)
  await tab(fon, 'เนื้อร้อง')
  const words = fon.locator('.lines p.on span')
  await expect(words).toBeVisible()
  const part = () => words.evaluate((e) => parseFloat(getComputedStyle(e).getPropertyValue('--p')))
  const seen: number[] = []
  for (let i = 0; i < 24; i++) { seen.push(await part().catch(() => 0)); await fon.waitForTimeout(100) }        // longer than one line of the made-up song
  expect(Math.max(...seen)).toBeGreaterThan(80); expect(Math.min(...seen)).toBeLessThan(30)
  expect(seen.filter((v, i) => i > 0 && v > (seen[i - 1] ?? 0)).length).toBeGreaterThan(15)                     // it moves on almost every look, so it is running, not jumping
  expect(await words.evaluate((e) => getComputedStyle(e).backgroundClip)).toBe('text')
  await remote(owner, 'หยุด')
  await expect(fon.getByTestId('now')).toContainText('หยุดชั่วคราว')
  await fon.waitForTimeout(300)                                                      // which line is on is looked at every 200 ms: paused right between two lines, it still has to move to the next
  const held = await part(); await fon.waitForTimeout(700)
  expect(Math.abs((await part()) - held)).toBeLessThan(0.5)
})

test('P3-CTL-01 tapping the song opens the remote: pause, move, skip, queue, and only for those who may', async ({ browser }) => {
  const { tv, owner, phones: [fon, ton] } = await party(browser, ['ฝน', 'ต้น'])
  await expect(owner.getByRole('button', { name: 'ควบคุมเพลงที่กำลังเล่น' })).toHaveCount(0)                      // nothing is playing
  await book(fon, 'แพ้ทาง'); await book(ton, 'ฝุ่น'); await start(tv); await jump(tv, 20)
  await expect(ton.getByTestId('now')).toContainText('กำลังร้อง')
  await expect(ton.getByRole('button', { name: 'ควบคุมเพลงที่กำลังเล่น' })).toHaveCount(0)
  await expect(fon.getByRole('button', { name: 'ควบคุมเพลงที่กำลังเล่น' })).toBeVisible()                        // the singer may as well
  await openRemote(owner)                                                                      // the name itself, not only the icon
  const sheet = owner.getByRole('dialog')
  await expect(sheet.getByRole('heading', { name: 'แพ้ทาง' })).toBeVisible()

  await sheet.getByRole('button', { name: 'หยุด' }).click()
  await expect.poll(async () => (await yt(tv)).s).toBe(2)
  await sheet.getByRole('button', { name: 'เล่นต่อ' }).click()
  await expect.poll(async () => (await yt(tv)).s).toBe(1)
  await expect(sheet.getByRole('button', { name: 'ข้าม 10 วิ' })).toBeEnabled()

  const near = async (want: number) => expect.poll(async () => Math.abs((await yt(tv)).t - want)).toBeLessThan(3)
  const slider = sheet.getByRole('slider', { name: 'ตำแหน่งในเพลง' }), b = (await slider.boundingBox())!
  await owner.mouse.move(b.x + 20, b.y + b.height / 2); await owner.mouse.down(); await owner.mouse.move(b.x + b.width * 0.3, b.y + b.height / 2, { steps: 5 })
  const during = (await yt(tv)).t
  await owner.mouse.move(b.x + b.width * 0.6, b.y + b.height / 2, { steps: 5 }); await owner.mouse.up()       // sent once, when let go
  expect(during).toBeLessThan(40)
  await near(78 * 0.6)
  const before = (await yt(tv)).t
  await expect(sheet.getByRole('button', { name: 'ถอย 10 วิ' })).toBeEnabled()
  await sheet.getByRole('button', { name: 'ถอย 10 วิ' }).click()
  await near(before - 10)
  await expect.poll(async () => Math.abs(Number(await slider.inputValue()) - (await yt(tv)).t)).toBeLessThan(3)
  await sheet.getByRole('button', { name: 'เริ่มใหม่' }).click()
  await near(0)
  for (const n of ['หยุด', 'ข้าม 10 วิ', 'เพลงถัดไป']) expect((await sheet.getByRole('button', { name: n }).boundingBox())?.height).toBeGreaterThanOrEqual(44)
  if (process.env.SHOTS) await owner.screenshot({ path: `${process.env.SHOTS}/remote.png` })

  await sheet.getByRole('button', { name: /ดูคิวเพลง\s*รออยู่ 1 เพลง/ }).click()
  await expect(owner.getByRole('dialog')).toHaveCount(0)
  await expect(owner.getByTestId('queue')).toContainText('ฝุ่น')
  await openRemote(owner); await sheet.getByRole('button', { name: 'เพลงถัดไป' }).click()
  await expect(owner.getByTestId('now')).toContainText('ฝุ่น')
  await expect(tv.getByTestId('nextup')).toHaveText('ต้น')
})

test('P2-MENU-01 the menu: the remote in a frame on top, a grid under it, all of it on a short phone', async ({ browser }) => {
  const { tv, owner, phones: [fon] } = await party(browser, ['ฝน'])
  for (const p of [owner, fon]) await p.setViewportSize({ width: 360, height: 615 })
  const menu = (p: Page) => p.getByRole('dialog')
  const fits = (p: Page) => menu(p).evaluate((e) => e.scrollHeight - e.clientHeight)
  await tab(owner, 'เพิ่มเติม')
  await expect(menu(owner).getByText('ยังไม่มีเพลงเล่นอยู่')).toBeVisible()
  if (process.env.SHOTS) await owner.screenshot({ path: `${process.env.SHOTS}/menu-idle.png` })
  await menu(owner).getByRole('button', { name: 'จองเพลง', exact: true }).click()                               // says what to do next, and does it
  await expect(menu(owner)).toHaveCount(0)
  await book(fon, 'แพ้ทาง'); await book(fon, 'ฝุ่น')
  await tab(owner, 'เพิ่มเติม'); await menu(owner).getByRole('button', { name: 'เริ่มร้องเลย' }).click()
  await expect.poll(async () => { try { return (await yt(tv)).s } catch { return -9 } }, { timeout: 15_000 }).toBe(1)

  await tab(owner, 'เพิ่มเติม')
  await expect(menu(owner).getByRole('button', { name: 'หยุด' })).toBeEnabled()
  await owner.waitForTimeout(400)
  expect(await fits(owner)).toBeLessThanOrEqual(0)                                                             // nothing hidden below the edge
  const at = await menu(owner).evaluate((e) => {
    const r = (s: string) => e.querySelector(s)!.getBoundingClientRect(), tiles = [...e.querySelectorAll('.tile')].map((t) => t.getBoundingClientRect())
    return { frame: r('.remote').top - e.getBoundingClientRect().top, under: Math.min(...tiles.map((t) => t.top)) - r('.remote').bottom, rows: new Set(tiles.map((t) => Math.round(t.top))).size, n: tiles.length, small: Math.min(...[...e.querySelectorAll('button')].map((b) => Math.min(b.offsetWidth, b.offsetHeight))) }
  })
  expect(at.frame).toBeLessThan(50); expect(at.under).toBeGreaterThan(0)
  expect(at.n).toBe(5); expect(at.rows).toBe(2); expect(at.small).toBeGreaterThanOrEqual(44)
  if (process.env.SHOTS) { await owner.screenshot({ path: `${process.env.SHOTS}/menu.png` }); await owner.evaluate(() => document.documentElement.classList.add('dark')); await owner.screenshot({ path: `${process.env.SHOTS}/menu-dark.png` }); await owner.evaluate(() => document.documentElement.classList.remove('dark')) }
  await menu(owner).getByRole('button', { name: 'หยุด' }).click()
  await expect.poll(async () => (await yt(tv)).s).toBe(2)
  await expect(menu(owner).getByRole('button', { name: 'เล่นต่อ' })).toBeVisible()                              // stays open: the next press is one tap away
  await menu(owner).getByRole('button', { name: 'โหมดมืด' }).click()
  await expect(owner.locator('html')).toHaveClass(/dark/)
  await expect(menu(owner).getByRole('button', { name: 'โหมดสว่าง' })).toBeVisible()
})
