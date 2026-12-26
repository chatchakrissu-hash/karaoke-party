/** What each refusal from the database means to the person holding the phone, and what to do next. */
const TEXT: Record<string, string> = {
  NAME_EMPTY: 'พิมพ์ชื่อเล่นก่อนเข้าห้อง',
  NAME_LONG: 'ชื่อยาวเกิน 16 ตัวอักษร ลองย่อให้สั้นลง',
  NAME_TAKEN: 'มีคนใช้ชื่อนี้ในห้องแล้ว ลองเติมอะไรต่อท้าย',
  CODE_EMPTY: 'พิมพ์รหัส 6 ตัวก่อน หรือกดไอคอนสแกน',
  ROOM_NOT_FOUND: 'ไม่พบห้องนี้ ตรวจรหัสบนทีวีอีกครั้ง',
  ROOM_FULL: 'ห้องนี้เต็มแล้ว ให้เพื่อนที่ไม่ได้ใช้กดออกจากห้องก่อน',
  ROOMS_FULL: 'ตอนนี้มีคนใช้ครบทุกห้อง ลองใหม่อีกสักพัก',
  CLAIM_USED: 'QR นี้ใช้ไปแล้ว ให้สแกน QR ที่อยู่บนทีวีตอนนี้',
  THIS_IS_TV: 'เครื่องนี้เป็นจอทีวีของห้องอยู่ ใช้มือถือเข้าแทน',
  NO_TV: 'ยังไม่มีจอ ให้เจ้าของห้องใส่รหัสบนเครื่องที่ต่อทีวี หรือใช้มือถือตัวเองเป็นจอ',
  TV_TAKEN: 'ห้องนี้มีจอทีวีเปิดอยู่แล้ว ให้เจ้าของห้องกด "เปลี่ยนจอทีวี" ในเมนูเพิ่มเติมก่อน',
  NOT_IN_ROOM: 'คุณไม่ได้อยู่ในห้องนี้แล้ว สแกน QR เข้าใหม่ได้เลย',
  NOT_ALLOWED: 'ทำได้เฉพาะเจ้าของห้องหรือเจ้าของเพลง',
  TOO_MANY_SONGS: 'จองไว้ครบ 5 เพลงแล้ว รอร้องไปก่อนสักเพลง',
  PARTNER_GONE: 'คู่ร้องออกจากห้องไปแล้ว เลือกคนใหม่',
  SONG_GONE: 'เพลงนี้ไม่อยู่ในคิวแล้ว',
  TOO_LATE: 'คืนเพลงไม่ทันแล้ว จองใหม่ได้เลย',
  SAY_EMPTY: 'พิมพ์ข้อความก่อนส่ง',
  SAY_SLOW: 'เพิ่งส่งไป รอ 3 วินาทีแล้วส่งใหม่',
  NO_SINGER: 'เพลงจบแล้ว ส่งได้ตอนมีคนกำลังร้อง',
  VOTE_CLOSED: 'ปิดให้คะแนนเพลงนี้แล้ว',
  SEARCH_USER_LIMIT: 'วันนี้คุณค้นใน YouTube ครบแล้ว วางลิงก์แทนได้เลย',
  SEARCH_DAY_LIMIT: 'วันนี้ค้นใน YouTube ครบทุกห้องแล้ว วางลิงก์แทนได้เลย',
  SEARCH_OFF: 'ยังไม่ได้เปิดการค้นใน YouTube วางลิงก์แทนได้เลย',
  SEARCH_FAILED: 'ค้นใน YouTube ไม่สำเร็จ ลองใหม่หรือวางลิงก์แทน',
  VIDEO_NOT_FOUND: 'ไม่พบคลิปนี้ คัดลอกลิงก์ใหม่จากปุ่มแชร์ของ YouTube',
  VIDEO_BLOCKED: 'เจ้าของคลิปไม่ให้เล่นนอก YouTube ลองคลิปอื่น',
  CAMERA_BLOCKED: 'เว็บนี้ยังไม่ได้รับอนุญาตให้ใช้กล้อง เปิดสิทธิ์กล้องในเบราว์เซอร์แล้วลองอีกครั้ง หรือพิมพ์รหัสแทน',
  CAMERA_NONE: 'เปิดกล้องจากหน้านี้ไม่ได้ ใช้แอปกล้องของมือถือสแกน หรือพิมพ์รหัสแทน',
  CAMERA_BUSY: 'แอปอื่นกำลังใช้กล้องอยู่ ปิดแอปนั้นแล้วลองอีกครั้ง',
  OFFLINE: 'เชื่อมต่อไม่ได้ เช็กอินเทอร์เน็ตแล้วลองอีกครั้ง',
  BUSY: 'มีคนเข้าพร้อมกันเยอะ รอสักครู่แล้วลองอีกครั้ง',
  ANON_OFF: 'ระบบยังไม่ได้เปิดให้เข้าแบบไม่สมัครสมาชิก แจ้งคนดูแลเว็บ',
  NO_DATABASE: 'ยังไม่ได้ติดตั้งฐานข้อมูล แจ้งคนดูแลเว็บ',
  UNKNOWN: 'มีบางอย่างผิดพลาด ลองอีกครั้ง',
}

export class Problem extends Error {
  constructor(readonly code: string) {
    super(TEXT[code] ?? TEXT.UNKNOWN)
  }
}

/** Turns whatever a library threw into something worth showing. */
export function problem(e: unknown): Problem {
  if (e instanceof Problem) return e
  const x = (e ?? {}) as { message?: string; code?: string; status?: number }
  const message = x.message ?? ''
  if (message in TEXT) return new Problem(message)
  if (x.code === 'anonymous_provider_disabled') return new Problem('ANON_OFF')
  if (x.status === 429 || x.code === 'over_request_rate_limit') return new Problem('BUSY')
  if (x.code === 'PGRST202' || x.code === '42883') return new Problem('NO_DATABASE')
  if (/fetch|network|load failed/i.test(message)) return new Problem('OFFLINE')
  console.error('[karaoke]', x.code ?? '', message)
  return new Problem('UNKNOWN')
}
