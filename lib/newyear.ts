const ICT = 7 * 3600_000

/** The next 1 January 00:00 in Thailand, as a UTC timestamp. */
export function nextNewYear(now: number): number {
  return Date.UTC(new Date(now + ICT).getUTCFullYear() + 1, 0, 1) - ICT
}

/** The screen counts down the last minute of the year by itself, and leaves the greeting up this long. */
export const LAST_MINUTE = 60_000, GREETING = 14_000
/** Further off than this, New Year has only just been. */
export const A_YEAR_AWAY = 364 * 864e5

/** The moment being counted down to. A rehearsal gives way when the real thing is less than a minute off, and midnight is still "the moment" while the greeting is up. */
export function countingTo(now: number, test: number | null): number {
  const real = nextNewYear(now - GREETING)
  return test === null || real - now <= LAST_MINUTE ? real : test
}

/** Days, and the rest as 05:12:33. */
export function timeLeft(ms: number): { days: number; clock: string } {
  const s = Math.max(0, Math.ceil(ms / 1000)), two = (n: number) => String(n).padStart(2, '0')
  return { days: Math.floor(s / 86_400), clock: [Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60].map(two).join(':') }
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
