// The rules people agreed on, checked against the real migration.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { openDb, rpc, as, mayListen } from '../scripts/local-db.mjs'

let db
before(async () => {
  db = await openDb()
  const { rows: [cfg] } = await db.query('select max_rooms, max_devices from private.settings')
  assert.deepEqual(cfg, { max_rooms: 15, max_devices: 12 })                 // the agreed limits ship as the default
  await db.query('update private.settings set max_rooms = 1000')            // these tests open more rooms than that
})
after(() => db.close())

const V = 'J_9B4mfqe2s'
const fails = (p, code) => assert.rejects(p, (e) => { assert.match(e.message, new RegExp(code)); return true })
const book = (room, uid, title, extra = {}) => rpc(db, uid, 'book_song', { p_room: room, p_video: V, p_title: title, ...extra })
const state = (room, uid) => rpc(db, uid, 'room_state', { p_room: room })
const titles = async (room, uid) => (await state(room, uid)).queue.map((s) => s.title)
const sql = (q, p) => db.query(q, p).then((r) => r.rows)

/** A room with its TV, an owner and some friends. */
async function party(friends = ['ฝน', 'ต้น']) {
  const tv = randomUUID(), owner = randomUUID()
  const made = await rpc(db, tv, 'create_room')
  const room = await rpc(db, owner, 'claim_room', { p_token: made.claim, p_name: 'เจ้าของ' })
  const { code } = await state(room, tv)
  const ids = []
  for (const name of friends) { const u = randomUUID(); await rpc(db, u, 'join_room', { p_code: code, p_name: name }); ids.push(u) }
  return { tv, owner, room, code, claim: made.claim, ids }
}

test('the first scan becomes the owner, and only once', async () => {
  const p = await party([])
  const s = await state(p.room, p.owner)
  assert.equal(s.owner, p.owner)
  assert.equal(s.scene, 'lobby')
  assert.match(p.code, /^[A-HJKMNP-Z2-9]{6}$/)
  await fails(rpc(db, randomUUID(), 'claim_room', { p_token: p.claim, p_name: 'คนอื่น' }), 'CLAIM_USED')
})

test('a friend cannot join before the owner has scanned', async () => {
  const tv = randomUUID()
  const made = await rpc(db, tv, 'create_room')
  const [{ code }] = await sql('select code from private.rooms where id = $1', [made.id])
  await fails(rpc(db, randomUUID(), 'join_room', { p_code: code, p_name: 'ฝน' }), 'ROOM_NOT_FOUND')
})

test('joining: wrong code, taken name, empty name, code in lower case', async () => {
  const p = await party(['ฝน'])
  await fails(rpc(db, randomUUID(), 'join_room', { p_code: 'ZZZZZZ', p_name: 'ก' }), 'ROOM_NOT_FOUND')
  await fails(rpc(db, randomUUID(), 'join_room', { p_code: p.code, p_name: ' ฝน ' }), 'NAME_TAKEN')
  await fails(rpc(db, randomUUID(), 'join_room', { p_code: p.code, p_name: '   ' }), 'NAME_EMPTY')
  assert.equal(await rpc(db, randomUUID(), 'join_room', { p_code: p.code.toLowerCase(), p_name: 'เจ' }), p.room)
})

test('a room holds 12 devices, TV included, and rejoining is not a new seat', async () => {
  const p = await party(Array.from({ length: 10 }, (_, i) => 'คน' + i))
  await fails(rpc(db, randomUUID(), 'join_room', { p_code: p.code, p_name: 'เกิน' }), 'ROOM_FULL')
  assert.equal(await rpc(db, p.ids[0], 'join_room', { p_code: p.code, p_name: 'คน0' }), p.room)
})

test('anyone in the room books straight into the queue, outsiders cannot', async () => {
  const p = await party()
  await book(p.room, p.ids[0], 'เพลงฝน')
  assert.deepEqual(await titles(p.room, p.ids[1]), ['เพลงฝน'])
  await fails(book(p.room, randomUUID(), 'แอบจอง'), 'NOT_IN_ROOM')
  await fails(book(p.room, p.tv, 'ทีวีจอง'), 'NOT_IN_ROOM')
  for (let i = 0; i < 4; i++) await book(p.room, p.ids[0], 'อีก' + i)
  await fails(book(p.room, p.ids[0], 'เกินห้า'), 'TOO_MANY_SONGS')
})

test('deleting: own song yes, partner yes, owner any, others no', async () => {
  const p = await party(['ฝน', 'ต้น', 'บอส'])
  const [fon, ton, boss] = p.ids
  const a = await book(p.room, fon, 'ของฝน'), b = await book(p.room, ton, 'คู่', { p_partner: boss }), c = await book(p.room, ton, 'ของต้น')
  await fails(rpc(db, ton, 'remove_song', { p_song: a }), 'NOT_ALLOWED')
  await fails(rpc(db, randomUUID(), 'remove_song', { p_song: a }), 'NOT_ALLOWED')
  await rpc(db, boss, 'remove_song', { p_song: b })
  await rpc(db, fon, 'remove_song', { p_song: a })
  await rpc(db, p.owner, 'remove_song', { p_song: c })
  assert.deepEqual(await titles(p.room, p.owner), [])
  // the owner of one room is nobody in another
  const other = await party()
  const d = await book(other.room, other.ids[0], 'ห้องอื่น')
  await fails(rpc(db, p.owner, 'remove_song', { p_song: d }), 'NOT_ALLOWED')
})

test('undo puts the song back where it was, only for whoever deleted it', async () => {
  const p = await party()
  const a = await book(p.room, p.ids[0], 'หนึ่ง'); await book(p.room, p.ids[1], 'สอง')
  await rpc(db, p.owner, 'remove_song', { p_song: a })
  await fails(rpc(db, p.ids[0], 'restore_song', { p_song: a }), 'TOO_LATE')
  await rpc(db, p.owner, 'restore_song', { p_song: a })
  assert.deepEqual(await titles(p.room, p.owner), ['หนึ่ง', 'สอง'])
  await rpc(db, p.owner, 'remove_song', { p_song: a })
  await sql(`update private.songs set removed_at = now() - interval '2 minutes' where id = $1`, [a])
  await fails(rpc(db, p.owner, 'restore_song', { p_song: a }), 'TOO_LATE')
})

test('songs are sung in the order they were booked, whoever booked them', async () => {
  const p = await party(['ฝน', 'ต้น', 'เนย'])
  const [fon, ton, noey] = p.ids
  await book(p.room, fon, 'ฝน1'); await book(p.room, fon, 'ฝน2'); await book(p.room, ton, 'ต้น1')
  assert.deepEqual(await titles(p.room, fon), ['ฝน1', 'ฝน2', 'ต้น1'])
  await rpc(db, p.tv, 'next_song', { p_room: p.room })
  await book(p.room, noey, 'เนย1')                                          // has not sung yet, still waits her turn
  assert.deepEqual(await titles(p.room, fon), ['ฝน2', 'ต้น1', 'เนย1'])
})

test('only the owner may bring a song forward: next, now, and never cutting off the wrong song', async () => {
  const p = await party()
  const [fon, ton] = p.ids
  const [a, b, c, d] = [await book(p.room, fon, 'ก'), await book(p.room, ton, 'ข'), await book(p.room, fon, 'ค'), await book(p.room, ton, 'ง')]
  for (const who of [fon, ton, p.tv, randomUUID()]) await fails(rpc(db, who, 'jump_song', { p_song: c, p_now: true }), 'NOT_ALLOWED')
  assert.deepEqual(await titles(p.room, fon), ['ก', 'ข', 'ค', 'ง'])
  // nobody singing: play starts it
  await rpc(db, p.owner, 'jump_song', { p_song: c, p_now: true, p_after: null })
  let s = await state(p.room, p.tv)
  assert.deepEqual([s.scene, s.current.title, s.queue.map((x) => x.title)], ['next', 'ค', ['ก', 'ข', 'ง']])
  // next: the singer carries on, the latest press is on top
  await rpc(db, p.owner, 'jump_song', { p_song: b, p_now: false }); await rpc(db, p.owner, 'jump_song', { p_song: d, p_now: false })
  s = await state(p.room, p.tv)
  assert.deepEqual([s.current.title, s.queue.map((x) => x.title)], ['ค', ['ง', 'ข', 'ก']])
  // now, but the song on screen changed since the owner looked: wait at the front instead
  await rpc(db, p.owner, 'jump_song', { p_song: a, p_now: true, p_after: b })
  s = await state(p.room, p.tv)
  assert.deepEqual([s.current.title, s.queue[0].title], ['ค', 'ก'])
  await rpc(db, p.owner, 'jump_song', { p_song: a, p_now: true, p_after: c })
  assert.equal((await state(p.room, p.tv)).current.title, 'ก')
  await fails(rpc(db, p.owner, 'jump_song', { p_song: c, p_now: true }), 'SONG_GONE')
  const other = await party()
  await fails(rpc(db, other.owner, 'jump_song', { p_song: b, p_now: true }), 'NOT_ALLOWED')
})

test('random order: owner only, drawn once and steady, and the booked order comes back', async () => {
  const p = await party()
  const [fon, ton] = p.ids
  const booked = ['ก', 'ข', 'ค', 'ง', 'จ']
  for (const [i, t] of booked.entries()) await book(p.room, i % 2 ? ton : fon, t)
  assert.equal((await state(p.room, fon)).order, 'booked')                    // the default
  await fails(rpc(db, fon, 'set_order', { p_room: p.room, p_order: 'random' }), 'NOT_ALLOWED')
  await fails(rpc(db, p.tv, 'set_order', { p_room: p.room, p_order: 'random' }), 'NOT_ALLOWED')
  await fails(rpc(db, p.owner, 'set_order', { p_room: p.room, p_order: 'loudest' }), 'BAD_ORDER')

  const drawn = async () => (await sql(`select title from private.songs where room_id = $1 and status = 'waiting' order by shuffle`, [p.room])).map((s) => s.title)
  const seen = new Set()
  for (let i = 0; i < 12; i++) {
    await rpc(db, p.owner, 'set_order', { p_room: p.room, p_order: 'random' })
    assert.deepEqual(await titles(p.room, fon), await drawn()); seen.add((await drawn()).join(''))
  }
  assert.ok(seen.size > 3, 'every press draws again')
  const before = await titles(p.room, fon)
  assert.deepEqual(await titles(p.room, ton), before, 'everyone sees the same order')
  await book(p.room, p.owner, 'ฉ')
  assert.deepEqual((await titles(p.room, fon)).filter((t) => t !== 'ฉ'), before, 'a new song does not reshuffle the rest')
  // what is shown first is what is sung first, and play still jumps ahead
  const last = (await state(p.room, fon)).queue.at(-1)
  await rpc(db, p.owner, 'jump_song', { p_song: last.id, p_now: false })
  assert.equal((await titles(p.room, fon))[0], last.title)
  await rpc(db, p.tv, 'next_song', { p_room: p.room })
  assert.equal((await state(p.room, fon)).current.title, last.title)
  await rpc(db, p.owner, 'set_order', { p_room: p.room, p_order: 'booked' })
  assert.deepEqual(await titles(p.room, fon), [...booked, 'ฉ'].filter((t) => t !== last.title))
})

test('a room for listening: owner only, straight from song to song, and singing comes back', async () => {
  const p = await party(), [fon, ton] = p.ids
  for (const [i, t] of ['ก', 'ข', 'ค', 'ง'].entries()) await book(p.room, i % 2 ? ton : fon, t)
  const now = () => state(p.room, fon)
  assert.equal((await now()).listen, false)                                    // the default
  for (const u of [fon, p.tv, randomUUID()]) await fails(rpc(db, u, 'set_listen', { p_room: p.room, p_listen: true }), 'NOT_ALLOWED')

  // singing: the next one is called up first
  await rpc(db, p.tv, 'next_song', { p_room: p.room })
  assert.equal((await now()).scene, 'next')
  await rpc(db, p.tv, 'set_scene', { p_room: p.room, p_song: (await now()).current.id, p_scene: 'sing' })

  // changing it leaves the song that is playing alone
  await rpc(db, p.tv, 'tick', { p_room: p.room, p_song: (await now()).current.id, p_pos: 40, p_dur: 200 })
  await rpc(db, p.owner, 'set_listen', { p_room: p.room, p_listen: true })
  const during = await now()
  assert.equal(during.listen, true); assert.equal(during.scene, 'sing'); assert.equal(during.current.title, 'ก'); assert.ok(during.pos >= 40)

  // listening: the next song is on at once, from its beginning, and a second press does not skip another
  await rpc(db, p.tv, 'next_song', { p_room: p.room, p_after: during.current.id }); await rpc(db, p.tv, 'next_song', { p_room: p.room, p_after: during.current.id })
  const after = await now()
  assert.equal(after.scene, 'sing'); assert.equal(after.current.title, 'ข'); assert.ok(after.pos < 5); assert.equal(after.dur, 0)
  await fails(rpc(db, fon, 'next_song', { p_room: p.room, p_after: after.current.id }), 'NOT_ALLOWED')       // still not a friend's choice

  await rpc(db, p.owner, 'set_listen', { p_room: p.room, p_listen: false })
  await rpc(db, p.tv, 'next_song', { p_room: p.room, p_after: after.current.id })
  assert.equal((await now()).scene, 'next'); assert.equal((await now()).current.title, 'ค')
  await rpc(db, p.owner, 'set_listen', { p_room: p.room, p_listen: true })
  await rpc(db, p.tv, 'next_song', { p_room: p.room, p_after: (await now()).current.id }); await rpc(db, p.tv, 'next_song', { p_room: p.room, p_after: (await now()).current.id })
  assert.equal((await now()).scene, 'lobby')                                   // nothing left to play
})

test('the countdown page: owner or screen only, holds the song for everybody and lets it go on where it was', async () => {
  const p = await party(), [fon, ton] = p.ids, now = () => state(p.room, ton)
  const set = (u, standby, trial = false) => rpc(db, u, 'set_countdown', { p_room: p.room, p_standby: standby, p_test: trial })
  await book(p.room, fon, 'ก'); await rpc(db, p.tv, 'next_song', { p_room: p.room }); const id = (await now()).current.id
  await rpc(db, p.tv, 'set_scene', { p_room: p.room, p_song: id, p_scene: 'sing' }); await rpc(db, p.tv, 'tick', { p_room: p.room, p_song: id, p_pos: 50, p_dur: 200 })
  for (const u of [fon, ton, randomUUID()]) await fails(set(u, true), 'NOT_ALLOWED')                       // not even the one who sings

  await set(p.owner, true)
  const up = await now(); assert.equal(up.standby, true); assert.equal(up.paused, true); assert.equal(up.countTo, null); assert.ok(up.pos >= 50 && up.pos < 52)
  await set(p.tv, true, true)                                                                             // a rehearsal while standing by
  const trial = await now(); assert.ok(trial.countTo - trial.now > 13 && trial.countTo - trial.now <= 15); assert.equal(trial.paused, true)
  await set(p.tv, true); assert.equal((await now()).countTo, null); assert.equal((await now()).paused, true)
  await set(p.owner, false)
  const back = await now(); assert.equal(back.standby, false); assert.equal(back.paused, false); assert.ok(back.pos >= 50 && back.pos < 52)

  await rpc(db, p.owner, 'control', { p_room: p.room, p_song: id, p_action: 'pause' })                    // paused by hand before: still paused after
  await set(p.owner, false, true); await set(p.tv, false); assert.equal((await now()).paused, true)

  const phoneOnly = randomUUID(), code = await rpc(db, phoneOnly, 'open_room', { p_name: 'เดี่ยว' }), [{ id: room }] = await sql('select id from private.rooms where code = $1', [code])
  await fails(rpc(db, phoneOnly, 'set_countdown', { p_room: room, p_standby: true }), 'NO_TV')
})

test('pressing next twice skips one song, not two', async () => {
  const p = await party()
  await book(p.room, p.ids[0], 'ก'); await book(p.room, p.ids[1], 'ข'); await book(p.room, p.owner, 'ค')
  await rpc(db, p.tv, 'next_song', { p_room: p.room })
  const { current } = await state(p.room, p.tv)
  await Promise.all([1, 2].map(() => rpc(db, p.tv, 'next_song', { p_room: p.room, p_after: current.id })))
  assert.equal((await state(p.room, p.tv)).current.title, 'ข')
})

test('pause, restart and skip: TV, owner and the singer only', async () => {
  const p = await party()
  const [singer, other] = p.ids
  await book(p.room, singer, 'เพลง')
  await rpc(db, p.tv, 'next_song', { p_room: p.room })
  const song = (await state(p.room, p.tv)).current.id
  await rpc(db, other, 'set_scene', { p_room: p.room, p_song: song, p_scene: 'sing' })
  assert.equal((await state(p.room, p.tv)).scene, 'next', 'only the TV moves the show on')
  await rpc(db, p.tv, 'set_scene', { p_room: p.room, p_song: song, p_scene: 'sing' })
  await fails(rpc(db, other, 'control', { p_room: p.room, p_song: song, p_action: 'pause' }), 'NOT_ALLOWED')
  await fails(rpc(db, other, 'next_song', { p_room: p.room, p_after: song }), 'NOT_ALLOWED')
  await rpc(db, p.tv, 'tick', { p_room: p.room, p_song: song, p_pos: 42.5, p_dur: 200 })
  await rpc(db, singer, 'control', { p_room: p.room, p_song: song, p_action: 'pause' })
  let s = await state(p.room, other)
  assert.equal(s.paused, true); assert.ok(Math.abs(s.pos - 42.5) < 1)
  await rpc(db, p.owner, 'control', { p_room: p.room, p_song: song, p_action: 'restart' })
  s = await state(p.room, other)
  assert.equal(s.paused, false); assert.ok(s.pos < 1); assert.equal(s.restarts, 1)
  await rpc(db, p.owner, 'next_song', { p_room: p.room, p_after: song })
  assert.equal((await state(p.room, other)).scene, 'lobby')
})

test('moving through the song and the size of the clip: TV, owner and the singer only', async () => {
  const p = await party(), [singer, other] = p.ids
  await book(p.room, singer, 'เพลง'); await rpc(db, p.tv, 'next_song', { p_room: p.room, p_after: null })
  const song = (await state(p.room, p.tv)).current.id, seek = (u, pos, s = song) => rpc(db, u, 'seek', { p_room: p.room, p_song: s, p_pos: pos })
  await seek(p.owner, 50)
  assert.equal((await state(p.room, p.tv)).pos, 0)                            // not singing yet: nothing to move
  await rpc(db, p.tv, 'set_scene', { p_room: p.room, p_song: song, p_scene: 'sing' })
  await rpc(db, p.tv, 'tick', { p_room: p.room, p_song: song, p_pos: 5, p_dur: 200 })
  const { restarts } = await state(p.room, p.tv)
  await seek(p.owner, 90)
  let s = await state(p.room, other)
  assert.ok(s.pos >= 90 && s.pos < 92); assert.equal(s.restarts, restarts + 1); assert.equal(s.paused, false)
  await seek(singer, 9999); assert.ok((await state(p.room, p.tv)).pos >= 198 && (await state(p.room, p.tv)).pos < 200)
  await seek(p.tv, -5); assert.ok((await state(p.room, p.tv)).pos < 2)
  await rpc(db, p.owner, 'control', { p_room: p.room, p_song: song, p_action: 'pause' }); await seek(p.owner, 30)
  s = await state(p.room, p.tv); assert.equal(Number(s.pos), 30); assert.equal(s.paused, true)      // still paused, at the new place
  await seek(p.owner, 60, song + 999); assert.equal(Number((await state(p.room, p.tv)).pos), 30)      // a late press for another song
  await fails(seek(other, 10), 'NOT_ALLOWED'); await fails(seek(randomUUID(), 10), 'NOT_ALLOWED'); await fails(seek(p.owner, 'NaN'), 'BAD_POS')

  assert.equal(s.wide, true)
  for (const u of [p.owner, p.tv, singer]) { const to = !(await state(p.room, p.tv)).wide; await rpc(db, u, 'set_wide', { p_room: p.room, p_wide: to }); assert.equal((await state(p.room, p.tv)).wide, to) }
  await fails(rpc(db, other, 'set_wide', { p_room: p.room, p_wide: true }), 'NOT_ALLOWED')
})

test('votes: friends only, one each, and the average is kept', async () => {
  const p = await party()
  const [singer, friend] = p.ids
  await book(p.room, singer, 'เพลง')
  await rpc(db, p.tv, 'next_song', { p_room: p.room })
  const song = (await state(p.room, p.tv)).current.id
  await rpc(db, p.tv, 'set_scene', { p_room: p.room, p_song: song, p_scene: 'sing' })
  await fails(rpc(db, friend, 'vote', { p_song: song, p_points: 90 }), 'VOTE_CLOSED')
  await rpc(db, p.tv, 'set_scene', { p_room: p.room, p_song: song, p_scene: 'score' })
  await fails(rpc(db, singer, 'vote', { p_song: song, p_points: 100 }), 'VOTE_CLOSED')
  for (const bad of [5000, 5, 110, -10]) await assert.rejects(rpc(db, friend, 'vote', { p_song: song, p_points: bad }))
  await rpc(db, friend, 'vote', { p_song: song, p_points: 0 })
  await rpc(db, friend, 'vote', { p_song: song, p_points: 50 })
  await rpc(db, p.owner, 'vote', { p_song: song, p_points: 100 })
  await rpc(db, p.tv, 'next_song', { p_room: p.room, p_after: song })
  assert.equal((await sql('select score from private.songs where id = $1', [song]))[0].score, 75)
})

test('swap_song: owner and singer may switch video version, others cannot', async () => {
  const p = await party()
  const [singer, friend] = p.ids
  await book(p.room, singer, 'เพลงเดิม')
  await rpc(db, p.tv, 'next_song', { p_room: p.room })
  const song = (await state(p.room, p.tv)).current.id
  await rpc(db, p.tv, 'set_scene', { p_room: p.room, p_song: song, p_scene: 'sing' })
  await rpc(db, p.tv, 'tick', { p_room: p.room, p_song: song, p_pos: 42, p_dur: 200 })
  await fails(rpc(db, friend, 'swap_song', { p_room: p.room, p_song: song, p_video: 'BBBBBBBBBBB', p_title: 'คีย์หญิง' }), 'NOT_ALLOWED')
  await rpc(db, singer, 'swap_song', { p_room: p.room, p_song: song, p_video: 'BBBBBBBBBBB', p_title: 'คีย์หญิง', p_artist: 'ศิลปิน', p_lead: 5 })
  let st = await state(p.room, p.tv)
  assert.equal(st.current.video, 'BBBBBBBBBBB')
  assert.equal(st.current.title, 'คีย์หญิง')
  assert.equal(st.current.lead, 5)
  assert.ok(st.pos < 2)
  await rpc(db, p.owner, 'swap_song', { p_room: p.room, p_song: song, p_video: 'CCCCCCCCCCC', p_title: 'มีเสียงร้อง' })
  st = await state(p.room, p.tv)
  assert.equal(st.current.video, 'CCCCCCCCCCC')
  assert.equal(st.current.title, 'มีเสียงร้อง')
  await fails(rpc(db, p.owner, 'swap_song', { p_room: p.room, p_song: song + 999, p_video: 'DDDDDDDDDDD', p_title: 'ไม่มี' }), 'SONG_GONE')
})

test('a cheer goes to the TV topic alone, and mashing the button is ignored', async () => {
  const p = await party()
  await book(p.room, p.ids[0], 'เพลง')
  await rpc(db, p.tv, 'next_song', { p_room: p.room })
  const song = (await state(p.room, p.tv)).current.id
  await rpc(db, p.tv, 'set_scene', { p_room: p.room, p_song: song, p_scene: 'sing' })
  for (let i = 0; i < 5; i++) await rpc(db, p.ids[1], 'cheer', { p_room: p.room, p_kind: 'malai' })
  await rpc(db, randomUUID(), 'cheer', { p_room: p.room, p_kind: 'malai' })
  const sent = await sql(`select topic from realtime.messages where event = 'cheer' and topic like '%' || $1`, [p.room])
  assert.deepEqual(sent.map((m) => m.topic), ['tv:' + p.room])
  assert.equal((await state(p.room, p.tv)).current.malai, 1)
})

test('quick taps travel together and are all counted; words reach the TV with a name, not too often', async () => {
  const p = await party(), [singer, fan] = p.ids, cheer = (u, kind, n) => rpc(db, u, 'cheer', { p_room: p.room, p_kind: kind, ...(n === undefined ? {} : { p_n: n }) })
  const say = (u, text) => rpc(db, u, 'say', { p_room: p.room, p_text: text })
  const last = async (event) => (await sql('select payload, topic from realtime.messages where event = $1 order by id desc limit 1', [event]))[0]
  const rest = () => sql(`update private.members set cheer_at = 'epoch', say_at = 'epoch' where room_id = $1`, [p.room])
  assert.equal(await cheer(fan, 'clap', 3), -1); await fails(say(fan, 'สู้ๆ'), 'NO_SINGER')               // nobody is singing yet
  await book(p.room, singer, 'เพลง'); await rpc(db, p.tv, 'next_song', { p_room: p.room, p_after: null })
  const song = (await state(p.room, p.tv)).current.id
  await rpc(db, p.tv, 'set_scene', { p_room: p.room, p_song: song, p_scene: 'sing' })
  assert.equal(await cheer(fan, 'malai', 7), 7); assert.equal(await cheer(fan, 'malai', 7), 0)              // the second came too soon: told so, not swallowed
  assert.equal((await state(p.room, p.tv)).current.malai, 7)
  assert.deepEqual((await last('cheer')).payload, { name: 'ต้น', kind: 'malai', song, n: 7 }); assert.equal((await last('cheer')).topic, 'tv:' + p.room)
  await rest(); assert.equal(await cheer(fan, 'gold', 9999), 10)
  await rest(); assert.equal(await cheer(fan, 'gold', -4), 1)
  await rest(); assert.equal(await cheer(fan, 'gold'), 1)                                                   // a page opened before this version sends no number
  await rest(); for (const k of ['rose', 'glow', 'toast', 'crown', 'laugh', 'drum', 'encore']) { assert.equal(await cheer(fan, k, 2), 2, k); await rest() }
  await fails(cheer(fan, 'bomb', 1), 'BAD_CHEER'); assert.equal(await cheer(randomUUID(), 'clap', 1), -1)

  await say(fan, '  เสียง\n\tดีมาก  '); assert.deepEqual((await last('say')).payload, { name: 'ต้น', text: 'เสียง ดีมาก' }); assert.equal((await last('say')).topic, 'tv:' + p.room)
  assert.deepEqual((await last('crowd')).payload, { said: { name: 'ต้น', text: 'เสียง ดีมาก' } }); assert.equal((await last('crowd')).topic, 'room:' + p.room)      // and to every phone
  await fails(say(fan, 'อีกที'), 'SAY_SLOW'); await rest()
  await fails(say(fan, ' \n '), 'SAY_EMPTY'); await fails(say(randomUUID(), 'ฮัลโหล'), 'NOT_IN_ROOM')
  await say(fan, 'ก'.repeat(90)); assert.equal((await last('say')).payload.text.length, 40)
})

test('listening: members hear their room, nobody else does', async () => {
  const p = await party(), q = await party()
  const hear = (uid, topic) => mayListen(db, uid, topic)
  assert.equal(await hear(p.ids[0], 'room:' + p.room), true)
  assert.equal(await hear(p.tv, 'room:' + p.room), true)
  assert.equal(await hear(p.tv, 'tv:' + p.room), true)
  assert.equal(await hear(p.ids[0], 'tv:' + p.room), false)
  assert.equal(await hear(q.owner, 'room:' + p.room), false)
  assert.equal(await hear(null, 'room:' + p.room), false)
  assert.equal(await hear(p.ids[0], 'room:not-a-room'), false)
  await rpc(db, p.ids[0], 'leave_room', { p_room: p.room })
  assert.equal(await hear(p.ids[0], 'room:' + p.room), false)
})

test('leaving takes your waiting songs along and keeps the duet as a solo', async () => {
  const p = await party()
  const [fon, ton] = p.ids
  await book(p.room, fon, 'ของฝน'); await book(p.room, ton, 'คู่กัน', { p_partner: fon })
  await rpc(db, fon, 'leave_room', { p_room: p.room })
  const s = await state(p.room, ton)
  assert.deepEqual(s.queue.map((x) => [x.title, x.names]), [['คู่กัน', ['ต้น']]])
  await fails(state(p.room, fon), 'NOT_IN_ROOM')
})

test('only the owner or the TV closes the room, and the code dies with it', async () => {
  const p = await party()
  await fails(rpc(db, p.ids[0], 'close_room', { p_room: p.room }), 'NOT_ALLOWED')
  await rpc(db, p.owner, 'close_room', { p_room: p.room })
  assert.equal((await state(p.room, p.ids[0])).scene, 'closed')
  await fails(rpc(db, randomUUID(), 'join_room', { p_code: p.code, p_name: 'สาย' }), 'ROOM_NOT_FOUND')
  await fails(book(p.room, p.ids[0], 'หลังปิด'), 'ROOM_NOT_FOUND')
})

test('a room opened on a phone: owner at once, friends and bookings before any TV, singing only with one', async () => {
  const owner = randomUUID(), fon = randomUUID(), tv = randomUUID()
  const code = await rpc(db, owner, 'open_room', { p_name: 'โอ๋' })
  assert.match(code, /^[A-HJKMNP-Z2-9]{6}$/)
  const room = await rpc(db, fon, 'join_room', { p_code: code, p_name: 'ฝน' })
  let s = await state(room, fon)
  assert.deepEqual([s.scene, s.owner, s.tv], ['lobby', owner, null])
  const a = await book(room, fon, 'ก'); await book(room, owner, 'ข')
  await fails(rpc(db, owner, 'next_song', { p_room: room }), 'NO_TV')
  await fails(rpc(db, owner, 'jump_song', { p_song: a, p_now: true }), 'NO_TV')
  assert.deepEqual(await titles(room, fon), ['ก', 'ข'])
  assert.equal(await rpc(db, tv, 'attach_tv', { p_code: code.toLowerCase() }), room)
  assert.equal(await mayListen(db, tv, 'tv:' + room), true)
  await rpc(db, tv, 'next_song', { p_room: room })
  s = await state(room, tv)
  assert.deepEqual([s.tv, s.scene, s.current.title], [tv, 'next', 'ก'])
})

test('a room code does not take the screen away; the owner or three silent minutes does', async () => {
  const p = await party()
  const other = randomUUID(), third = randomUUID()
  await fails(rpc(db, other, 'attach_tv', { p_code: p.code }), 'TV_TAKEN')
  await fails(rpc(db, other, 'attach_tv', { p_code: 'ZZZZZZ' }), 'ROOM_NOT_FOUND')
  assert.equal(await rpc(db, p.tv, 'attach_tv', { p_code: p.code }), p.room, 'the same TV may always come back')
  await book(p.room, p.ids[0], 'ก'); await book(p.room, p.ids[1], 'ข')
  await rpc(db, p.tv, 'next_song', { p_room: p.room })
  await fails(rpc(db, p.ids[0], 'release_tv', { p_room: p.room }), 'NOT_ALLOWED')
  await rpc(db, p.owner, 'release_tv', { p_room: p.room })
  let s = await state(p.room, p.owner)
  assert.deepEqual([s.tv, s.scene, s.current, s.queue.map((x) => x.title)], [null, 'lobby', null, ['ก', 'ข']])   // the song cut short is first again
  await fails(state(p.room, p.tv), 'NOT_IN_ROOM')
  assert.equal(await mayListen(db, p.tv, 'room:' + p.room), false)
  await rpc(db, other, 'attach_tv', { p_code: p.code })
  await fails(rpc(db, third, 'attach_tv', { p_code: p.code }), 'TV_TAKEN')
  await sql(`update private.rooms set tv_seen_at = now() - interval '4 minutes' where id = $1`, [p.room])
  await rpc(db, third, 'attach_tv', { p_code: p.code })
  assert.equal((await state(p.room, p.owner)).tv, third)
})

test('one owner, one open room: opening another closes the first and tells it', async () => {
  const owner = randomUUID()
  const first = await rpc(db, owner, 'open_room', { p_name: 'โอ๋' })
  const [{ id }] = await sql('select id from private.rooms where code = $1', [first])
  const second = await rpc(db, owner, 'open_room', { p_name: 'โอ๋' })
  assert.notEqual(first, second)
  assert.equal((await sql('select scene from private.rooms where id = $1', [id]))[0].scene, 'closed')
  assert.equal((await sql(`select payload->>'scene' as s from realtime.messages where topic = 'room:' || $1 order by id desc limit 1`, [id]))[0].s, 'closed')
})

test('the home page offers only rooms you are in and that are still open', async () => {
  const p = await party(), mine = (u) => rpc(db, u, 'my_rooms')
  assert.deepEqual(await mine(p.owner), [{ code: p.code, owner: true, people: 3 }])
  assert.deepEqual(await mine(p.ids[0]), [{ code: p.code, owner: false, people: 3 }])
  assert.deepEqual(await mine(randomUUID()), [])                             // a stranger learns nothing, and neither does the TV
  assert.deepEqual(await mine(p.tv), [])
  await fails(mine(null), 'permission denied')
  const q = await party([])
  await rpc(db, p.ids[0], 'join_room', { p_code: q.code, p_name: 'ฝน' })
  assert.deepEqual((await mine(p.ids[0])).map((r) => r.code), [q.code, p.code])   // the latest first
  await rpc(db, p.ids[0], 'leave_room', { p_room: p.room })
  assert.deepEqual((await mine(p.ids[0])).map((r) => r.code), [q.code])
  await rpc(db, q.owner, 'close_room', { p_room: q.room })
  assert.deepEqual(await mine(p.ids[0]), [])
})

test('a TV that opens a new room closes its old one and tells the phones in it', async () => {
  const p = await party()
  await rpc(db, p.tv, 'create_room')
  assert.equal((await state(p.room, p.ids[0])).scene, 'closed')
  const [last] = await sql(`select payload->>'scene' as scene from realtime.messages where topic = 'room:' || $1 order by id desc limit 1`, [p.room])
  assert.equal(last.scene, 'closed')
})

test('no more rooms than the limit, except with the host key; idle rooms give their place back', async () => {
  await sql(`update private.rooms set scene = 'closed'`)
  await sql(`update private.settings set max_rooms = 2, host_key = 'mine'`)
  const a = await party([]); await party([])
  await fails(rpc(db, randomUUID(), 'create_room'), 'ROOMS_FULL')
  await fails(rpc(db, randomUUID(), 'create_room', { p_key: 'guess' }), 'ROOMS_FULL')
  assert.ok((await rpc(db, randomUUID(), 'create_room', { p_key: 'mine' })).id)
  await sql(`update private.rooms set seen_at = now() - interval '4 hours' where id = $1`, [a.room])
  await sql(`update private.settings set max_rooms = 3`)
  assert.ok((await rpc(db, randomUUID(), 'create_room')).id)
  assert.equal((await sql('select scene from private.rooms where id = $1', [a.room]))[0].scene, 'closed')
  await sql(`update private.settings set max_rooms = 1000, host_key = null`)
})

test('search budget: cached answers are free, each person and the whole day have a limit', async () => {
  const p = await party()
  const ask = (u, q) => rpc(db, u, 'begin_search', { p_room: p.room, p_q: q })
  await sql('update private.settings set searches_user = 2, searches_day = 3')
  assert.deepEqual(await ask(p.ids[0], 'ก'), { go: true }); await ask(p.ids[0], 'ข')
  await fails(ask(p.ids[0], 'ค'), 'SEARCH_USER_LIMIT')
  await rpc(db, null, 'save_search', { p_q: 'ก', p_results: [{ id: V }] }, 'service_role')
  assert.deepEqual(await ask(p.ids[0], 'ก'), { results: [{ id: V }] })
  await ask(p.ids[1], 'ง')
  await fails(ask(p.owner, 'จ'), 'SEARCH_DAY_LIMIT')
  await fails(rpc(db, p.owner, 'save_search', { p_q: 'ปลอม', p_results: [] }), 'permission denied')
})

test('no table is reachable and no function works without signing in', async () => {
  const tables = (await sql(`select table_name from information_schema.tables where table_schema = 'private'`)).map((r) => r.table_name)
  assert.ok(tables.length >= 7)
  for (const t of tables) await fails(as(db, randomUUID(), `select * from private.${t}`), 'permission denied')
  assert.deepEqual(await sql(`select table_name from information_schema.tables where table_schema = 'public'`), [])
  const fns = await sql(`select p.oid::regprocedure::text as sig, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as auth,
                         n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','private')`)
  assert.deepEqual(fns.filter((f) => f.anon).map((f) => f.sig), [])
  assert.deepEqual(fns.filter((f) => f.nspname === 'private' && f.auth).map((f) => f.sig), ['private.can_listen(text)'])
  await fails(as(db, randomUUID(), `insert into realtime.messages (topic, extension, event) values ('room:x', 'broadcast', 'state')`), 'row-level security')
})

test('the TV hands the cheering on to every phone: only the TV, only names in the room, and never more than it should', async () => {
  const p = await party(), [singer, fan] = p.ids, pass = (u, list) => rpc(db, u, 'pass_cheers', { p_room: p.room, p_cheers: JSON.stringify(list) })
  const sent = () => sql(`select topic, payload from realtime.messages where event = 'crowd' and topic like '%' || $1 order by id`, [p.room])
  await pass(p.tv, [{ name: 'ต้น', kind: 'clap', n: 14 }, { name: 'ฝน', kind: 'heart' }, { name: 'คนนอก', kind: 'clap', n: 1 }, { name: 'ต้น', kind: '<b>', n: 1 }, { name: 'ต้น', kind: 'rose', n: 5000 }])
  const [one] = await sent()
  assert.equal(one.topic, 'room:' + p.room)
  assert.deepEqual(one.payload.cheers.sort((a, b) => a.kind.localeCompare(b.kind)), [{ name: 'ต้น', kind: 'clap', n: 14 }, { name: 'ฝน', kind: 'heart', n: 1 }, { name: 'ต้น', kind: 'rose', n: 99 }])
  for (const u of [p.owner, singer, fan, randomUUID()]) await fails(pass(u, [{ name: 'ต้น', kind: 'clap', n: 1 }]), 'NOT_ALLOWED')
  await pass(p.tv, []); await pass(p.tv, [{ name: 'คนนอก', kind: 'clap', n: 1 }]); await fails(pass(p.tv, { name: 'ต้น' }), 'BAD_CHEER')
  assert.equal((await sent()).length, 1)                                    // nothing to say is not a message
  await rpc(db, fan, 'leave_room', { p_room: p.room }); await pass(p.tv, [{ name: 'ต้น', kind: 'clap', n: 1 }])
  assert.equal((await sent()).length, 1)                                    // someone who left does not cheer any more
})
