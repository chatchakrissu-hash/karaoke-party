/** GMM Karaoke opens every clip with its own intro; the recording, and so the lyric timing, starts this many seconds in. */
export const GMM = 'GMM Karaoke'
export const GMM_LEAD = 18

export type Parsed = { title: string; artist: string; lead: number }

const ENTITIES: Record<string, string> = { '&amp;': '&', '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>' }

/** "คาราโอเกะ ซ่อนกลิ่น (Saun-Glin) - PALMY [ Original Karaoke ]" → ซ่อนกลิ่น / PALMY */
export function parseTitle(raw: string, channel: string): Parsed {
  const lead = channel === GMM ? GMM_LEAD : 0
  const text = raw
    .replace(/&(amp|quot|#39|lt|gt);/g, (m) => ENTITIES[m] ?? m)
    .replace(/[[【][^\]】]*[\]】]/g, ' ')
    .replace(/^\s*(คาราโอเกะ|karaoke)\s*[:|-]?\s*/i, '')
    .replace(/\s*(original\s+karaoke|คาราโอเกะ|\(\s*karaoke\s*\)|karaoke)\s*$/i, '')
    .replace(/[[(【]\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
  // "เพลง (Romanised) ศิลปิน", with or without a dash: the romanised name marks where the title ends
  const roman = text.match(/^(.*[฀-๿].*?)\s*\([^()฀-๿]*[A-Za-z][^()฀-๿]*\)\s*[-–|]?\s*(\S.*)$/)
  if (roman?.[1] && roman[2]) return { title: roman[1].trim().slice(0, 120), artist: roman[2].replace(/^[-–|]\s*/, '').trim().slice(0, 120), lead }
  const cut = text.search(/\s[-–|]\s/)
  const song = cut > 0 ? text.slice(0, cut) : text
  const artist = cut > 0 ? text.slice(cut + 3) : channel
  const title = song.replace(/\s*\([A-Za-z0-9 .,'’"!?-]+\)\s*$/, '').trim() || song.trim() || raw.trim()
  return { title: title.slice(0, 120), artist: artist.trim().slice(0, 120), lead }
}

/** The 11-character id from any link YouTube's share button produces. */
export function videoId(link: string): string | null {
  return link.trim().match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/)?.[1] ?? null
}
