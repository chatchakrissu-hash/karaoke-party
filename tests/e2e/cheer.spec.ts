import { expect, test, type Page } from '@playwright/test'
import { book, heard, jump, listen, party, start, tab } from './support'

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
  const asked: number[] = []
  ton.on('request', (r) => { if (r.url().endsWith('/rpc/cheer')) asked.push((r.postDataJSON() as { p_n: number }).p_n) })
  await tapFast(ton, 'ปรบมือ', 14)
  await expect(ton.getByTestId('combo')).toHaveText('คอมโบ ×14')
  await expect(tv.getByTestId('cheers')).toContainText('ต้น ปรบมือ×14')
  expect(asked.reduce((a, b) => a + b, 0)).toBe(14); expect(asked.length).toBeLessThanOrEqual(4)             // fourteen taps, a handful of messages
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
  await expect(ton.getByText('ขึ้นทีวีแล้ว')).toBeVisible()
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
