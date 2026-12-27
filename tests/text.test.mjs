import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseTitle, videoId } from '../lib/title.ts'
import { parseLrc, pickSheet, lineAt, sungPart } from '../lib/lyrics.ts'
import { countingTo, nextNewYear, thaiYear, timeLeft } from '../lib/newyear.ts'
import { readScan } from '../lib/scan.ts'
import { cheerWave, CHEERS, SOUNDS } from '../lib/cheerSound.ts'
import { copy } from '../lib/copy.ts'
import { installView } from '../lib/install.ts'

test('song and artist come out of real channel titles', () => {
  const g = (t) => parseTitle(t, 'GMM Karaoke')
  assert.deepEqual(g('คาราโอเกะ ซ่อนกลิ่น (Saun-Glin) - PALMY [ Original Karaoke ]'), { title: 'ซ่อนกลิ่น', artist: 'PALMY', lead: 18 })
  assert.deepEqual(g('คาราโอเกะ คนบ้านเดียวกัน  - ไผ่ พงศธร [ Original Karaoke ]'), { title: 'คนบ้านเดียวกัน', artist: 'ไผ่ พงศธร', lead: 18 })
  assert.deepEqual(g('คาราโอเกะ เกลียดเธอไม่ลง (Glead-Ter-Mai-Long) Calories Blah Blah [ Original Karaoke ]'), { title: 'เกลียดเธอไม่ลง', artist: 'Calories Blah Blah', lead: 18 })
  assert.deepEqual(g('คาราโอเกะ ขอแค่ได้รู้ (Kor-Kae-Dai-Rou)- โก้ เศกพล'), { title: 'ขอแค่ได้รู้', artist: 'โก้ เศกพล', lead: 18 })
  assert.deepEqual(g('คาราโอเกะ นับหนึ่งถึงสาม (Nap - Nueng -Thueng -Sam) จอห์น วิญญู'), { title: 'นับหนึ่งถึงสาม', artist: 'จอห์น วิญญู', lead: 18 })
  assert.deepEqual(g('คาราโอเกะ เก็บใจใส่ (กุญแจ) - OHO'), { title: 'เก็บใจใส่ (กุญแจ)', artist: 'OHO', lead: 18 })
  assert.deepEqual(g('คาราโอเกะ เธอคือกำลังใจ - ไม้เมือง ['), { title: 'เธอคือกำลังใจ', artist: 'ไม้เมือง', lead: 18 })
  assert.deepEqual(g('คาราโอเกะ 149.6 - bodyslam'), { title: '149.6', artist: 'bodyslam', lead: 18 })
  assert.deepEqual(parseTitle('เพลงของเรา &amp; เพื่อน', 'ช่องอื่น'), { title: 'เพลงของเรา & เพื่อน', artist: 'ช่องอื่น', lead: 0 })
})

test('ordinary clips: the song and the singer, whichever side each is on, without the channel\'s decorations', () => {
  const is = (raw, channel, title, artist) => assert.deepEqual(parseTitle(raw, channel), { title, artist, lead: 0 }, raw)
  is('ฝุ่น - BIG ASS「Official MV」', 'GMM GRAMMY OFFICIAL', 'ฝุ่น', 'BIG ASS')
  is('แพ้ทาง - LABANOON [Official Audio]', 'genierock', 'แพ้ทาง', 'LABANOON')
  is('SCRUBB - ทุกอย่าง [Official MV]', 'What The Duck', 'ทุกอย่าง', 'SCRUBB')
  is('ไผ่ พงศธร - คนบ้านเดียวกัน (Official Music Video)', 'ไผ่ พงศธร Official', 'คนบ้านเดียวกัน', 'ไผ่ พงศธร')      // both Thai: the channel tells
  is('คนบ้านเดียวกัน - ไผ่ พงศธร : อาร์ สยาม [Official MV]', 'Rsiam', 'คนบ้านเดียวกัน', 'ไผ่ พงศธร : อาร์ สยาม')
  is('Taylor Swift - Anti-Hero (Official Music Video)', 'TaylorSwiftVEVO', 'Anti-Hero', 'Taylor Swift')
  is('Oasis - Wonderwall (Official Video)', 'Some Channel', 'Wonderwall', 'Oasis')
  is('ลาลาลอย (100%) - The TOYS | Official MV', 'Smallroom', 'ลาลาลอย (100%)', 'The TOYS')
  is('คิดถึง (Miss You) | Lyric Video', 'Bodyslam Official', 'คิดถึง', 'Bodyslam')
  is('ก่อนฤดูฝน', 'The TOYS - Topic', 'ก่อนฤดูฝน', 'The TOYS')
  is('Official MV ฝุ่น', 'BIG ASS', 'Official MV ฝุ่น', 'BIG ASS')                                         // odd, but never empty
  assert.equal(parseTitle('ฝุ่น - BIG ASS (Karaoke Version)', 'ช่องอื่น').title, 'ฝุ่น')
})

test('every kind of YouTube link gives the id, anything else gives null', () => {
  const id = 'J_9B4mfqe2s'
  for (const l of [`https://youtu.be/${id}?si=abc`, `https://www.youtube.com/watch?v=${id}&t=3`, `https://m.youtube.com/watch?app=desktop&v=${id}`, `https://youtube.com/shorts/${id}`]) assert.equal(videoId(l), id)
  for (const l of ['', 'hello', 'https://youtube.com/@gmmkaraoke', `https://youtu.be/${id}extra`]) assert.equal(videoId(l), null)
})

test('a scanned QR code gives a room code or the owner\'s secret, and nothing else', () => {
  const secret = '3f2b8c1e-0a4d-4e6f-9b7a-1c2d3e4f5a6b'
  for (const t of ['https://karaoke.example/r/AB2CD3', 'http://localhost:4800/r/ab2cd3', 'https://karaoke.example/r/AB2CD3/?from=line', ' AB2CD3 ']) assert.deepEqual(readScan(t), { code: 'AB2CD3' })
  assert.deepEqual(readScan(`https://karaoke.example/claim#${secret}`), { claim: secret })
  for (const t of ['', 'https://karaoke.example/', 'https://karaoke.example/r/AB2', 'https://karaoke.example/r/AB2CD3/more', 'https://karaoke.example/claim#nope', `https://karaoke.example/claim#${secret}x`, 'https://line.me/ti/p/AB2CD3', 'javascript:alert(1)//r/AB2CD3', 'WIFI:S:home;P:12345678;;', '00020101021129370016A000000677010111']) assert.equal(readScan(t), null)
})

test('lyric timing: parse, choose by length, find the line', () => {
  const lines = parseLrc('[00:10.50] หนึ่ง\n[00:12.00]\n[01:02.00] สอง\nไม่ใช่เนื้อ')
  assert.deepEqual(lines, [{ at: 10.5, text: 'หนึ่ง' }, { at: 62, text: 'สอง' }])
  assert.deepEqual([0, 10.5, 61.9, 500].map((t) => lineAt(lines, t)), [-1, 0, 0, 1])
  const s = [{ dur: 231, lines }, { dur: 274, lines }]
  assert.equal(pickSheet(s, 297, 18).dur, 274)
  assert.equal(pickSheet([], 297, 18), null)
  // a song that merely shares the title is refused unless its length fits closely
  const other = [{ dur: 262, lines, loose: true }]
  assert.equal(pickSheet(other, 297, 18), null); assert.equal(pickSheet(other, 285, 18).dur, 262); assert.equal(pickSheet(other, 0, 18), null)
  assert.equal(pickSheet([{ dur: 200, lines }], 297, 18), null)
})

test('the colour runs through a line until the next one, and does not crawl through a long break', () => {
  const lines = [{ at: 10, text: 'ทดสอบ หนึ่ง' }, { at: 14, text: 'ทดสอบ สอง' }, { at: 60, text: 'ทดสอบ สาม' }]
  assert.equal(sungPart(lines, 0, 9), 0); assert.equal(sungPart(lines, 0, 10), 0)
  assert.ok(Math.abs(sungPart(lines, 0, 11.84) - 0.5) < 0.01)
  assert.equal(sungPart(lines, 0, 13.9), 1)
  assert.equal(sungPart(lines, 1, 20), 1)                                    // 46 seconds of music follow: sung in a few, not in 46
  assert.ok(sungPart(lines, 2, 61) > 0 && sungPart(lines, 2, 61) < 1)
  assert.equal(sungPart(lines, -1, 5), 0); assert.equal(sungPart(lines, 9, 5), 0)
})

test('installing: each kind of browser is told what it can really do', () => {
  const at = (ua, more = {}) => installView({ ua, standalone: false, touchMac: false, offered: false, ...more })
  const android = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36', iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1'
  assert.equal(at(android), 'browser'); assert.equal(at(android, { offered: true }), 'offer')
  assert.equal(at(iphone), 'ios'); assert.equal(at('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari', { touchMac: true }), 'ios')       // an iPad says it is a Mac
  assert.equal(at(iphone + ' Line/14.19.1'), 'in-app'); assert.equal(at(android + ' [FBAN/FB4A;FBAV/490]', { offered: true }), 'in-app')
  for (const ua of [android, iphone]) assert.equal(at(ua, { standalone: true, offered: true }), 'installed')
  for (const v of ['ios', 'in-app', 'browser']) assert.ok(copy.install.steps[v].length >= 3)
})

test('every cheer makes its own sound: short, never clipped, never silent, ending quietly', () => {
  const kinds = SOUNDS, loud = {}
  assert.deepEqual([...CHEERS].sort(), Object.keys(copy.cheer.kinds).sort())        // every button on the phone has a sound on the TV
  for (const k of kinds) {
    const w = cheerWave(k, 44_100), top = Math.max(...Array.from({ length: Math.ceil(w.length / 1000) }, (_, i) => Math.max(...w.slice(i * 1000, i * 1000 + 1000).map(Math.abs))))
    loud[k] = Math.sqrt(w.reduce((a, v) => a + v * v, 0) / w.length)
    assert.ok(w.length / 44_100 <= (k === 'fever' ? 3.5 : 2.5), k); assert.ok(top > 0.45 && top <= 0.9001, `${k} ${top}`)
    assert.ok(loud[k] > 0.05 && loud[k] < 0.2, `${k} ${loud[k]}`); assert.ok(Math.abs(w.at(-1)) < 0.01, k)
  }
  assert.equal(new Set(Object.values(loud).map((v) => v.toFixed(4))).size, kinds.length)
})

test('midnight is Thai midnight wherever the server or laptop thinks it is', () => {
  const at = (s) => nextNewYear(Date.parse(s))
  assert.equal(new Date(at('2026-12-25T00:00:00Z')).toISOString(), '2026-12-31T17:00:00.000Z')
  assert.equal(new Date(at('2026-12-31T16:59:59Z')).toISOString(), '2026-12-31T17:00:00.000Z')
  assert.equal(new Date(at('2026-12-31T17:00:01Z')).toISOString(), '2027-12-31T17:00:00.000Z')
  assert.equal(thaiYear(at('2026-12-25T00:00:00Z')), 2570)
})

test('the last minute, the greeting and a rehearsal all count to the right moment', () => {
  const t = Date.parse, midnight = t('2026-12-31T17:00:00Z')
  assert.equal(countingTo(t('2026-12-31T16:59:00Z'), null) - t('2026-12-31T16:59:00Z'), 60_000)      // 23:59 in Thailand, not 23:59 where the server is
  assert.equal(countingTo(midnight + 13_000, null), midnight)                                        // the greeting still belongs to this midnight
  assert.equal(countingTo(midnight + 15_000, null), t('2027-12-31T17:00:00Z'))
  const evening = t('2026-12-31T13:00:00Z'), test = evening + 15_000
  assert.equal(countingTo(evening, test), test); assert.equal(countingTo(evening + 20_000, test), test)
  assert.equal(countingTo(midnight - 30_000, midnight - 20_000), midnight, 'the real thing wins')
  assert.deepEqual(timeLeft(4 * 864e5 + 5 * 36e5 + 12 * 6e4 + 33_000), { days: 4, clock: '05:12:33' }); assert.deepEqual(timeLeft(-5), { days: 0, clock: '00:00:00' })
})
