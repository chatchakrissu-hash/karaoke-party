import { expect, test as base, type Browser, type Page } from '@playwright/test'

/** Closes every phone and TV a test opened. Left open they pile up until the computer runs out of memory. */
export const test = base.extend<{ tidy: void }>({ tidy: [async ({ browser }, use) => { await use(); await Promise.all(browser.contexts().map((c) => c.close())) }, { auto: true }] })

/** Stands in for YouTube's player script: same commands and events, time runs for real, no network. */
const FAKE_YOUTUBE = `
window.YT = { Player: class {
  constructor(el, o) {
    this.o = o; this.t = 0; this.s = -1; this.d = 78; this.quiet = Boolean(o.playerVars.mute); this.rate = 1; this.jumps = 0; window.fakeYt = this;
    const f = document.createElement('div'); f.id = 'fake'; f.tabIndex = -1; f.style.cssText = 'position:absolute;inset:0'; el.replaceWith(f);
    f.addEventListener('click', () => { if (this.s === 1) this.go(2); else if (this.s === 2) this.go(1) });      // the real one does this too
    setTimeout(() => o.events.onReady(), 30);
    this.beat = setInterval(() => { if (this.s === 1) { this.t += 0.1 * this.rate; if (this.t >= this.d) this.go(0) } }, 100);
  }
  go(s) { this.s = s; if (s === 1) this.began = true; this.o.events.onStateChange({ data: s }) }
  loadVideoById({ videoId, startSeconds }) { this.v = videoId; this.t = startSeconds || 0; this.began = false; if (videoId === 'BLOCKED0000') return this.o.events.onError({ data: 150 }); this.go(3); clearTimeout(this.w); this.w = setTimeout(() => { if (this.s === 3) this.go(1) }, 150) }
  playVideo() { if (this.v) this.go(1) } pauseVideo() { clearTimeout(this.w); if (this.began) this.go(2); else this.s = -1 } stopVideo() { clearTimeout(this.w); this.v = null; this.s = 5 }
  mute() { this.quiet = true } unMute() { this.quiet = false } setPlaybackRate(r) { this.rate = r }
  seekTo(t) { this.t = t; this.jumps++ } getCurrentTime() { return this.t } getDuration() { return this.v ? this.d : 0 } getPlayerState() { return this.s } destroy() { clearInterval(this.beat); clearTimeout(this.w); this.s = -1; this.v = null }
} };
window.onYouTubeIframeAPIReady();
`
/** Made-up words: no real song's lyrics belong in this repo. One line every two seconds of a 60-second recording. */
const SHEET = [{ dur: 60, lines: Array.from({ length: 28 }, (_, i) => ({ at: 4 + i * 2, text: `บรรทัดทดสอบ ${i + 1}` })) }]

type FakeWindow = Window & { fakeYt: { t: number; s: number; v: string; quiet: boolean; rate: number; jumps: number } }
export const yt = (tv: Page) => tv.evaluate(() => { const y = (window as unknown as FakeWindow).fakeYt; return { t: y.t, s: y.s, v: y.v, quiet: y.quiet, rate: y.rate, jumps: y.jumps } })
export const jump = (tv: Page, t: number) => tv.evaluate((t) => { (window as unknown as FakeWindow).fakeYt.t = t }, t)

async function open(browser: Browser, phone: boolean, path: string) {
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 800 } : { width: 1280, height: 720 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.route(/youtube\.com\/iframe_api/, (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_YOUTUBE }))
  await page.route('https://i.ytimg.com/**', (r) => r.abort())
  await page.route('**/api/lyrics?**', (r) => r.fulfill({ json: new URL(r.request().url()).searchParams.get('t') === 'ไม่มีเนื้อ' ? [] : SHEET }))
  await page.route('**/api/video?**', (r) => {
    const id = new URL(r.request().url()).searchParams.get('id')
    if (id === 'NOEMBED0000') return r.fulfill({ status: 422, json: { error: 'VIDEO_BLOCKED' } })
    return r.fulfill({ json: { video: id, title: id === 'NOLYRIC0000' ? 'ไม่มีเนื้อ' : 'เพลงจากลิงก์', artist: 'ช่องทดสอบ', lead: 0 } })
  })
  await page.goto(path)
  return page
}

export const phonePage = (b: Browser, path: string) => open(b, true, path)
export const tvPage = (b: Browser) => open(b, false, '/')

export async function enter(page: Page, name: string, button: string) {
  await page.getByLabel('ชื่อเล่นของคุณ').fill(name)
  await page.getByRole('button', { name: button, exact: true }).click()
}

/** A TV, its owner "โอ๋" and the named friends, all connected. */
export async function party(browser: Browser, friends: string[] = [], tvPath = '/') {
  const tv = await open(browser, false, tvPath)
  await tv.getByRole('button', { name: 'สร้างห้อง', exact: true }).click()
  await expect(tv.getByText('QR นี้ใช้ได้ครั้งเดียว')).toBeVisible()
  const claim = await tv.evaluate(() => '/claim#' + (JSON.parse(localStorage.getItem('karaoke-tv-room') ?? '{}') as { claim: string }).claim)
  const owner = await open(browser, true, claim)
  await enter(owner, 'โอ๋', 'เปิดห้อง')
  await expect(tv.getByTestId('code')).toHaveText(/^[A-HJKMNP-Z2-9]{6}$/)
  const code = (await tv.getByTestId('code').textContent()) ?? ''
  const phones = await Promise.all(friends.map(async (n) => { const p = await open(browser, true, `/r/${code}`); await enter(p, n, 'เข้าห้อง'); await live(p); return p }))
  await live(owner)
  return { tv, owner, code, claim, phones: phones as [Page, Page] }
}

export const live = (p: Page) => expect(p.locator('[data-live="true"]')).toBeVisible()
export const tab = (p: Page, name: string) => p.getByRole('navigation').getByRole('button', { name, exact: true }).click()

export async function book(p: Page, title: string, partner?: string) {
  await tab(p, 'จองเพลง')
  await p.getByLabel('ค้นหาเพลง').fill(title)
  await p.getByRole('button', { name: `จองเพลง ${title}`, exact: true }).first().click()
  if (partner) await p.getByRole('dialog').getByRole('button', { name: partner, exact: true }).click()
  await p.getByRole('button', { name: 'จองเพลงนี้' }).click()
  await expect(p.getByRole('dialog')).toHaveCount(0)
}

export async function bookLink(p: Page, link: string) {
  await tab(p, 'จองเพลง')
  await p.getByRole('button', { name: 'วางลิงก์ YouTube เอง' }).click()
  await p.getByLabel('ลิงก์คลิปคาราโอเกะ').fill(link)
  await p.getByRole('button', { name: 'ใช้คลิปนี้' }).click()
}
export async function useLink(p: Page) {
  await expect(p.getByLabel('ชื่อเพลง')).toBeVisible()
  await p.getByRole('button', { name: 'ใช้คลิปนี้' }).click()
  await p.getByRole('button', { name: 'จองเพลงนี้' }).click()
  await expect(p.getByRole('dialog')).toHaveCount(0)
}

export async function start(tv: Page) {
  await tv.getByRole('button', { name: 'เริ่มร้องเลย' }).click()
  await expect(tv.getByTestId('singer')).toBeVisible()
  await expect.poll(async () => (await yt(tv)).s).toBe(1)
}

/** Opens the "more" menu, presses one key of the remote in it, and closes the menu again. */
export async function remote(p: Page, name: 'หยุด' | 'เล่นต่อ' | 'เริ่มใหม่' | 'เพลงถัดไป') {
  await tab(p, 'เพิ่มเติม')
  await p.getByRole('dialog').getByRole('button', { name, exact: true }).click()
  if (name !== 'เพลงถัดไป') await p.keyboard.press('Escape')
  await expect(p.getByRole('dialog')).toHaveCount(0)
}

/** A finger on the name of the song at the top, wherever that lands. */
export async function openRemote(p: Page) {
  const b = await p.getByTestId('now').boundingBox()
  if (!b) throw new Error('no song bar')
  await p.mouse.click(b.x + 40, b.y + 12)
}

/** Counts the sounds that really start, with how long each one is. */
export const listen = (tv: Page) => tv.evaluate(() => {
  const w = window as unknown as { heard: number[] }, start = AudioBufferSourceNode.prototype.start
  w.heard = []
  AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...a) { if (this.context.state === 'running') w.heard.push(Math.round((this.buffer?.duration ?? 0) * 10) / 10); return start.apply(this, a) }
})
export const heard = (tv: Page) => tv.evaluate(() => (window as unknown as { heard: number[] }).heard)
