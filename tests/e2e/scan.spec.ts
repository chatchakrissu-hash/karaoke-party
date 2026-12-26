import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Browser, type Page } from '@playwright/test'
import QRCode from 'qrcode'
import { enter, live, party, phonePage, tvPage } from './support'

/**
 * A film of the TV as a phone's camera sees it: the real screen, tilted, in a dim room, a little soft and grainy.
 * `size` is how wide the TV looks in the picture; `[x, y]` is the point of the TV the camera is aimed at.
 */
async function film(tv: Page, folder: string, size: number, [x, y]: [number, number]) {
  const shot = (await tv.screenshot()).toString('base64')
  const luma = await tv.evaluate(async ({ shot, size, x, y }) => {
    const img = new Image(); img.src = `data:image/png;base64,${shot}`; await img.decode()
    const W = 1920, H = 1080, c = document.createElement('canvas'); c.width = W; c.height = H
    const g = c.getContext('2d')!; g.fillStyle = '#1a1410'; g.fillRect(0, 0, W, H)
    const k = size / img.width
    g.filter = 'blur(0.8px) brightness(.85)'
    g.setTransform(Math.cos(.09) * k, Math.sin(.09) * k, -Math.sin(.05) * k, Math.cos(.05) * k, W / 2, H / 2)
    g.drawImage(img, -x * img.width, -y * img.height)
    const p = g.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H)
    for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(255, .3 * p[i * 4]! + .59 * p[i * 4 + 1]! + .11 * p[i * 4 + 2]! + ((i * 7919) % 17) - 8))
    let s = ''; for (let i = 0; i < out.length; i += 32768) s += String.fromCharCode(...out.subarray(i, i + 32768))
    return btoa(s)
  }, { shot, size, x, y })
  const frame = Buffer.concat([Buffer.from('FRAME\n'), Buffer.from(luma, 'base64'), Buffer.alloc(1920 * 1080 / 2, 128)])
  const file = join(folder, 'tv.y4m')
  writeFileSync(file, Buffer.concat([Buffer.from('YUV4MPEG2 W1920 H1080 F10:1 Ip A1:1 C420jpeg\n'), frame, frame]))
  return file
}

/** Where the QR code is on the TV, as fractions of the screen. */
async function qrAt(tv: Page): Promise<[number, number]> {
  const b = (await tv.locator('.qr').first().boundingBox())!, v = tv.viewportSize()!
  return [(b.x + b.width / 2) / v.width, (b.y + b.height / 2) / v.height]
}

const scan = (p: Page) => p.getByRole('button', { name: 'สแกน QR บนจอ' }).click()

test.describe('scanning', () => {
  let folder = '', phones: Browser[] = []
  test.beforeEach(() => { folder = mkdtempSync(join(tmpdir(), 'karaoke-scan-')); phones = [] })
  test.afterEach(async () => { for (const b of phones) await b.close(); rmSync(folder, { recursive: true, force: true }) })

  /** A browser whose camera shows the film. */
  const withCamera = async (launch: (args: string[]) => Promise<Browser>, file: string) => {
    const b = await launch(['--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${file}`])
    phones.push(b)
    return b
  }

  test('P2-ROOM-17 a friend scans the TV from the code box, up close and from across the room', async ({ browser, playwright, baseURL }) => {
    const { tv, code } = await party(browser)
    const launch = (args: string[]) => playwright.chromium.launch({ channel: 'chrome', args })
    for (const [name, size] of [['ใกล้', 1900], ['ไกล', 760]] as const) {
      const phone = await phonePage(await withCamera(launch, await film(tv, folder, size, await qrAt(tv))), `${baseURL}/`)
      await phone.context().grantPermissions(['camera'], { origin: baseURL })
      const box = await phone.getByRole('button', { name: 'สแกน QR บนจอ' }).boundingBox()
      expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44)
      if (process.env.SHOTS) await phone.screenshot({ path: `${process.env.SHOTS}/scan-home.png` })
      await scan(phone)
      await expect(phone).toHaveURL(`${baseURL}/r/${code}`)
      await enter(phone, name, 'เข้าห้อง')
      await live(phone)
      await expect(tv.getByText(name)).toBeVisible()
    }
  })

  test('P2-ROOM-18 the owner scans the first QR code the same way', async ({ browser, playwright, baseURL }) => {
    const tv = await tvPage(browser)
    await tv.getByRole('button', { name: 'สร้างห้อง', exact: true }).click()
    await expect(tv.getByText('QR นี้ใช้ได้ครั้งเดียว')).toBeVisible()
    const file = await film(tv, folder, 1500, await qrAt(tv))
    const phone = await phonePage(await withCamera((args) => playwright.chromium.launch({ channel: 'chrome', args }), file), `${baseURL}/`)
    await phone.context().grantPermissions(['camera'], { origin: baseURL })
    await scan(phone)
    await enter(phone, 'โอ๋', 'เปิดห้อง')
    await expect(tv.getByTestId('code')).toHaveText(/^[A-HJKMNP-Z2-9]{6}$/)
  })

  test('P2-ROOM-19 permission refused then given, somebody else\'s QR code, and turning the camera off', async ({ browser, playwright, baseURL }) => {
    const poster = await tvPage(browser)
    await poster.setContent(`<body style="margin:0;display:grid;place-items:center;height:100vh"><div class="qr"><img src="${await QRCode.toDataURL('https://line.me/ti/p/AB2CD3', { width: 420 })}"></div>`)
    const file = await film(poster, folder, 1500, [.5, .5])
    const phone = await phonePage(await withCamera((args) => playwright.chromium.launch({ channel: 'chrome', args }), file), `${baseURL}/`)
    await scan(phone)
    await expect(phone.getByText('เว็บนี้ยังไม่ได้รับอนุญาตให้ใช้กล้อง')).toBeVisible()
    if (process.env.SHOTS) await phone.screenshot({ path: `${process.env.SHOTS}/scan-refused.png` })

    await phone.context().grantPermissions(['camera'], { origin: baseURL })
    await phone.evaluate(() => {
      const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      navigator.mediaDevices.getUserMedia = async (c) => { const s = await ask(c); (window as unknown as { cam: MediaStream }).cam = s; return s }
    })
    await phone.getByRole('button', { name: 'ลองอีกครั้ง' }).click()
    await expect(phone.getByText('QR นี้ไม่ใช่ของห้องคาราโอเกะ')).toBeVisible()
    if (process.env.SHOTS) await phone.screenshot({ path: `${process.env.SHOTS}/scan-open.png` })
    await phone.getByRole('button', { name: 'ปิดกล้อง' }).click()
    await expect(phone.getByRole('dialog')).toHaveCount(0)
    expect(await phone.evaluate(() => (window as unknown as { cam: MediaStream }).cam.getTracks().map((t) => t.readyState))).toEqual(['ended'])   // the camera light goes out
    await expect(phone).toHaveURL(`${baseURL}/`)
    await expect(phone.getByRole('textbox', { name: 'รหัสห้อง' })).toHaveValue('')
  })
})
