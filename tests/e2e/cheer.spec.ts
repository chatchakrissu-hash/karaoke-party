import { expect, type Page } from '@playwright/test'
import { book, heard, jump, listen, party, start, tab, test, yt } from './support'

/** Taps as a person does: all of them on the same button, faster than the network. */
const tapFast = (p: Page, name: string, times: number, every = 45) => p.evaluate(async ({ name, times, every }) => {
  const b = [...document.querySelectorAll<HTMLButtonElement>('.chg button')].find((x) => x.textContent?.includes(name))!
  for (let i = 0; i < times; i++) { b.click(); await new Promise((r) => setTimeout(r, every)) }
}, { name, times, every })

test('P5-CHR-03 every quick tap is counted, on the phone at once and on the TV together', async ({ browser }) => {
  const { tv, phones: [fon, ton] } = await party(browser, ['ฝน', 'ต้น'])
  await book(fon, 'แพ้ทาง'); await tab(ton, 'เชียร์')
  await expect(ton.getByRole('button', { name: 'ปรบมือ' })).toBeDisabled()                                   // nobody is singing yet
  await start(tv)
  await expect(ton.getByRole('button', { name: 'ปรบมือ' })).toBeEnabled()
  const taken: number[] = []                                                                                // what the database took; a request that came too soon is answered 0 and goes again
  ton.on('response', async (r) => { if (r.url().endsWith('/rpc/cheer')) taken.push(Number(await r.json())) })
  await tapFast(ton, 'ปรบมือ', 14)
  await expect(ton.getByTestId('combo')).toHaveText('คอมโบ ×14')
  await expect(tv.getByTestId('cheers')).toContainText('ต้น ปรบมือ×14')
  await expect.poll(() => taken.reduce((a, b) => a + b, 0)).toBe(14); expect(taken.filter(Boolean).length).toBeLessThanOrEqual(4)             // fourteen taps, a handful of messages
  await expect(ton.getByTestId('combo')).toHaveCount(0)
  for (const n of ['ปรบมือ', 'ตีกลองยาว', 'เอาอีก']) { const b = (await ton.getByRole('button', { name: n }).boundingBox())!; expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44) }

  for (const c of ['โปรยกุหลาบ', 'โบกแท่งไฟ', 'ชนแก้ว', 'สวมมงกุฎ', 'ฮาแตก', 'ตีกลองยาว', 'โปรยทอง', 'เอาอีก']) {
    await ton.getByRole('button', { name: c, exact: true }).click()
    await expect(tv.getByTestId('cheers')).toContainText(`ต้น ${c}`)
  }
  const pictures = await tv.locator('.crowd img').evaluateAll((l) => (l as HTMLImageElement[]).map((i) => [i.src.split('/').pop(), i.complete && i.naturalWidth > 0]))
  expect(pictures.filter(([, ok]) => !ok)).toEqual([])
  await jump(tv, 77.6)
  await expect(tv.getByTestId('fan')).toHaveText('กองเชียร์ตัวยง ต้น เชียร์ไป 22 ครั้ง')
})

test('P5-CHR-04 cheering hard fills the meter and sets off the fever, once', async ({ browser }) => {
  const { tv, phones: [fon, ton], owner } = await party(browser, ['ฝน', 'ต้น'])
  await book(fon, 'แพ้ทาง'); await listen(tv); await start(tv)
  await tab(ton, 'เชียร์'); await tab(owner, 'เชียร์')
  await ton.getByRole('button', { name: 'กรี๊ด' }).click()
  await expect.poll(async () => Number(await tv.getByTestId('meter').getAttribute('data-full'))).toBeGreaterThan(0)
  await expect(tv.getByText('ฟีเวอร์!')).toHaveCount(0)
  await Promise.all([tapFast(ton, 'กรี๊ด', 30), tapFast(owner, 'จุดพลุ', 30)])
  await expect(tv.getByText('ฟีเวอร์! กองเชียร์จัดเต็ม')).toBeVisible()
  await expect(tv.getByTestId('meter')).toHaveAttribute('data-full', '100')
  expect(await tv.locator('.paper').count()).toBeGreaterThan(20)
  expect((await heard(tv)).filter((s) => s === 3.4)).toHaveLength(1)
  await expect(tv.getByText('ฟีเวอร์!')).toHaveCount(0, { timeout: 12_000 })
  await expect(tv.locator('.paper')).toHaveCount(0)
})

test('P5-CHR-05 a message goes up on the TV with its sender, one every three seconds', async ({ browser }) => {
  const { tv, phones: [fon, ton] } = await party(browser, ['ฝน', 'ต้น'])
  await book(fon, 'แพ้ทาง'); await start(tv); await tab(ton, 'เชียร์')
  await ton.getByRole('button', { name: 'ท่อนนี้ขนลุก' }).click()
  await expect(tv.getByTestId('cheers')).toContainText('ต้นท่อนนี้ขนลุก')
  await expect(ton.getByText('ขึ้นทุกจอแล้ว')).toBeVisible()
  await ton.getByLabel('ข้อความถึงคนร้อง').fill('<b>ขอเพลงช้าหน่อย</b>')
  await ton.getByRole('button', { name: 'ส่ง', exact: true }).click()
  await expect(ton.getByText('เพิ่งส่งไป')).toBeVisible()
  await expect(ton.getByLabel('ข้อความถึงคนร้อง')).toHaveValue('<b>ขอเพลงช้าหน่อย</b>')                       // refused: what was typed is still there
  await ton.waitForTimeout(3000)
  await ton.getByRole('button', { name: 'ส่ง', exact: true }).click()
  await expect(tv.getByTestId('cheers')).toContainText('<b>ขอเพลงช้าหน่อย</b>')                               // shown as typed, never as code
  await expect(ton.getByLabel('ข้อความถึงคนร้อง')).toHaveValue('')
})

test('P5-CHR-06 light sticks: every phone the same colour at the same moment, and waving cheers', async ({ browser }) => {
  const { tv, phones: [fon, ton] } = await party(browser, ['ฝน', 'ต้น'])
  for (const p of [fon, ton]) { await tab(p, 'เชียร์'); await p.getByRole('button', { name: 'เปิดแท่งไฟ' }).click() }          // works between songs too
  const color = (p: Page) => p.getByTestId('stick').getAttribute('data-color')
  const seen = new Set<string | null>(); let same = 0
  for (let i = 0; i < 14; i++) { const [a, b] = await Promise.all([color(fon), color(ton)]); seen.add(a); if (a === b) same++; await fon.waitForTimeout(370) }
  expect(seen.size).toBeGreaterThanOrEqual(3); expect(same).toBeGreaterThanOrEqual(12)                         // a look may fall right on a change
  await ton.getByRole('button', { name: 'ปิดแท่งไฟ' }).click()
  await expect(ton.getByTestId('stick')).toHaveCount(0)
  await book(ton, 'แพ้ทาง'); await start(tv)
  const move = (force: number) => fon.evaluate((x) => { window.dispatchEvent(new DeviceMotionEvent('devicemotion', { acceleration: { x, y: 0, z: 0 } })) }, force)
  await move(3)                                                                                               // only holding it
  await expect(fon.getByText(/โบกไปแล้ว/)).toHaveCount(0)
  await move(20)
  await expect(fon.getByText('โบกไปแล้ว 1 ครั้ง')).toBeVisible()
  await expect(tv.getByTestId('cheers')).toContainText('ฝน โบกแท่งไฟ')
})

test('P5-ALL-01 cheers and messages show on every phone, whatever page it is on, and never on the clip', async ({ browser }) => {
  const { tv, owner, phones: [fon, ton] } = await party(browser, ['ฝน', 'ต้น'])
  for (const p of [fon, owner]) await p.emulateMedia({ reducedMotion: 'no-preference' })
  await book(fon, 'แพ้ทาง'); await start(tv)
  for (const p of [fon, owner]) await p.getByRole('button', { name: 'ดูคลิป', exact: true }).click()
  await tab(fon, 'เนื้อร้อง'); await tab(owner, 'จองเพลง'); await tab(ton, 'เชียร์')
  await expect(ton.getByRole('button', { name: 'ปรบมือ' })).toBeEnabled()
  await ton.getByRole('button', { name: 'ส่งหัวใจ' }).click()
  for (const p of [fon, owner]) { await expect(p.getByTestId('buzz')).toContainText('ต้น ส่งหัวใจ'); expect(await p.locator('.risers span').count()).toBeGreaterThan(1) }
  await expect(ton.getByTestId('buzz')).not.toContainText('ส่งหัวใจ')                                        // your own already flew from your finger

  await ton.getByRole('button', { name: 'ท่อนนี้ขนลุก' }).click()
  for (const p of [fon, owner, ton]) await expect(p.getByTestId('buzz')).toContainText('ต้นท่อนนี้ขนลุก')
  await fon.waitForTimeout(300)
  if (process.env.SHOTS) { await fon.screenshot({ path: `${process.env.SHOTS}/buzz-lyrics.png` }); await owner.screenshot({ path: `${process.env.SHOTS}/buzz-add.png` }) }
  for (const p of [fon, owner]) {
    const m = await p.evaluate(() => {
      const r = (s: string) => document.querySelector(s)!.getBoundingClientRect(), clip = r('.watch'), chip = r('.says p'), at = document.elementFromPoint(chip.left + 20, chip.top + chip.height / 2)
      return { under: chip.top - clip.bottom, inside: chip.left >= 0 && chip.right <= innerWidth && chip.bottom <= r('.nav').top, through: !at?.closest('.buzz'), cut: getComputedStyle(document.querySelector('.under')!).overflow }
    })
    expect(m.under).toBeGreaterThan(0); expect(m.inside).toBe(true); expect(m.through).toBe(true); expect(m.cut).toBe('clip')
  }
  await owner.getByRole('button', { name: /^จองเพลง / }).last().click()                                      // the page underneath still works
  await expect(owner.getByRole('dialog')).toBeVisible(); await owner.keyboard.press('Escape')
  await expect(fon.getByTestId('buzz')).toBeEmpty({ timeout: 12_000 })                                       // and it all goes away again
  expect((await yt(fon)).s).toBe(1)
})

test('P5-ALL-02 many people tapping fast: all of it arrives, in a few messages', async ({ browser }) => {
  const { tv, owner, phones: [fon, ton] } = await party(browser, ['ฝน', 'ต้น'])
  await book(fon, 'แพ้ทาง'); await start(tv)
  await tab(ton, 'เชียร์'); await tab(owner, 'เชียร์'); await tab(fon, 'คิวเพลง')
  await expect(fon.getByTestId('watch')).toHaveCount(0)                                                      // without the clip they show just the same
  await expect(ton.getByRole('button', { name: 'ปรบมือ' })).toBeEnabled()
  let passed = 0, cheered = 0
  tv.on('request', (r) => { if (r.url().endsWith('/rpc/pass_cheers')) passed++ })
  for (const p of [ton, owner]) p.on('request', (r) => { if (r.url().endsWith('/rpc/cheer')) cheered++ })
  const began = Date.now()
  await Promise.all([tapFast(ton, 'ปรบมือ', 25), tapFast(owner, 'จุดพลุ', 25)])
  await expect(fon.getByTestId('buzz')).toContainText('ต้น ปรบมือ×25'); await expect(fon.getByTestId('buzz')).toContainText('โอ๋ จุดพลุ×25')
  expect(cheered).toBeGreaterThan(5)
  expect(passed).toBeLessThanOrEqual(Math.ceil((Date.now() - began) / 1500) + 1)
  await ton.waitForTimeout(3200); const quiet = passed; await ton.waitForTimeout(2500); expect(passed).toBe(quiet)      // nobody cheers: nothing is sent
})
