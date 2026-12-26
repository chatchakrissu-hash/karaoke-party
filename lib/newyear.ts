const ICT = 7 * 3600_000

/** The next 1 January 00:00 in Thailand, as a UTC timestamp. */
export function nextNewYear(now: number): number {
  return Date.UTC(new Date(now + ICT).getUTCFullYear() + 1, 0, 1) - ICT
}

/** Buddhist-era year at that moment in Thailand. */
export function thaiYear(at: number): number {
  return new Date(at + ICT).getUTCFullYear() + 543
}

/** "อีก 6 วัน 3 ชั่วโมง" */
export function untilText(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60_000))
  const d = Math.floor(m / 1440)
  const h = Math.floor(m / 60) % 24
  return d ? `อีก ${d} วัน ${h} ชั่วโมง` : h ? `อีก ${h} ชั่วโมง ${m % 60} นาที` : `อีก ${m} นาที`
}
