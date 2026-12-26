export type Line = { at: number; text: string }
/** `loose`: found by title alone, so it may be another song of the same name. */
export type Sheet = { dur: number; lines: Line[]; loose?: boolean }

/** "[01:02.30] …" → seconds and text. Empty lines are instrumental breaks and are dropped. */
export function parseLrc(lrc: string): Line[] {
  const out: Line[] = []
  for (const row of lrc.split('\n')) {
    const m = row.match(/^\s*\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*?)\s*$/)
    if (m?.[3]) out.push({ at: Number(m[1]) * 60 + Number(m[2]), text: m[3] })
  }
  return out.sort((a, b) => a.at - b.at)
}

/**
 * The version whose length is closest to the recording inside the clip. Wrong words on every phone
 * are worse than none, so a length that is far off is refused, sooner when only the title matched.
 */
export function pickSheet(sheets: Sheet[], clip: number, lead: number): Sheet | null {
  if (!clip) return sheets.find((s) => !s.loose) ?? null
  const off = (s: Sheet) => Math.abs(s.dur - (clip - lead))
  return sheets.filter((s) => off(s) <= (s.loose ? 12 : 30)).sort((a, b) => off(a) - off(b))[0] ?? null
}

/**
 * How much of line `i` has been sung at `t` seconds, 0 to 1. The source says when a line starts, not each
 * word, so the pace is a guess: until the next line, but no slower than people sing when a long break follows.
 */
export function sungPart(lines: Line[], i: number, t: number): number {
  const l = lines[i]
  if (!l) return 0
  const letters = l.text.replace(/[\s\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/g, '').length      // vowels and tone marks above or below take no time of their own
  const gap = (lines[i + 1]?.at ?? Infinity) - l.at
  return Math.min(1, Math.max(0, (t - l.at) / Math.max(0.3, Math.min(gap * 0.92, letters * 0.45 + 0.6))))
}

/** Index of the line being sung at `t` seconds, or -1 during the intro. */
export function lineAt(lines: Line[], t: number): number {
  let i = -1
  while (i + 1 < lines.length && (lines[i + 1]?.at ?? Infinity) <= t) i++
  return i
}
