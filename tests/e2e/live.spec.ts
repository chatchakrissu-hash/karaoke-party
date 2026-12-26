import { expect } from '@playwright/test'
import { party, tab, test } from './support'

// Needs the real keys, and spends one of the day's 100 YouTube searches, so it only runs when asked:
//   LIVE=1 npx playwright test live      with `npm run dev` already open
test.skip(!process.env.LIVE, 'runs only with LIVE=1')

test('P4-SRCH-03 a real YouTube search, then the same words again from the cache', async ({ browser }) => {
  const { owner, phones: [fon] } = await party(browser, ['ฝน'])
  const search = async (p: typeof fon) => {
    await tab(p, 'จองเพลง')
    await p.getByLabel('ค้นหาเพลง').fill('ก่อนฤดูฝน')
    const answer = p.waitForResponse((r) => r.url().endsWith('/api/search'))
    await p.getByRole('button', { name: 'ค้น "ก่อนฤดูฝน" ใน YouTube' }).click()
    const r = await answer
    expect(r.status(), await r.text()).toBe(200)
    await expect(p.getByTestId('youtube').getByRole('listitem').first()).toBeVisible()
    return p.getByTestId('youtube').getByRole('listitem').count()
  }
  const n = await search(fon)
  expect(n).toBeGreaterThan(3)
  expect(await search(owner)).toBe(n)

  await fon.getByRole('button', { name: 'เพลงปกติ' }).click()
  const answer = fon.waitForResponse((r) => r.url().endsWith('/api/search'))
  await fon.getByRole('button', { name: 'ค้น "ก่อนฤดูฝน" ใน YouTube' }).click()
  const songs = (await (await answer).json()) as { title: string; artist: string }[]
  console.log(songs.map((s) => `${s.title} / ${s.artist}`).join('\n'))
  await tab(owner, 'เพิ่มเติม'); for (let i = 0; i < 2; i++) await owner.getByRole('dialog').getByRole('button', { name: 'ปิดห้อง' }).click()      // a real room: do not leave it open
  expect(songs.length).toBeGreaterThan(3); expect(songs.some((s) => /คาราโอเกะ|karaoke/i.test(s.title + s.artist))).toBe(false)
})
