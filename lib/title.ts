/** GMM Karaoke opens every clip with its own intro; the recording, and so the lyric timing, starts this many seconds in. */
export const GMM = 'GMM Karaoke'
export const GMM_LEAD = 18

export type Parsed = { title: string; artist: string; lead: number }

const ENTITIES: Record<string, string> = { '&amp;': '&', '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>' }

const unescape = (s: string) => s.replace(/&(amp|quot|#39|lt|gt);/g, (m) => ENTITIES[m] ?? m)
const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')
const THAI = /[฀-๿]/

/**
 * An ordinary clip: "ฝุ่น - BIG ASS「Official MV」" → ฝุ่น / BIG ASS, "Taylor Swift - Anti-Hero (Official Music Video)" → Anti-Hero / Taylor Swift.
 * Which side is the singer? The one the channel is named after; failing that a Thai title beside a foreign band name; failing
 * that Thai channels put the song first and everyone else the singer.
 */
function parseSong(raw: string, channel: string): Parsed {
  const text = unescape(raw)
    .replace(/[[【「『《][^\]】」』》]*[\]】」』》]/g, ' ')
    .replace(/\([^)]*\b(official|m\/?v|video|audio|lyrics?|visuali[sz]er|live|teaser|4k|hd)\b[^)]*\)/gi, ' ')
    .replace(/(\S)\s*[|:–-]?\s*\bofficial\b.*$/i, '$1')
    .replace(/(\S)\s*[|:–-]?\s*\b(music video|lyrics? video|m\/?v|lyrics?|audio)\s*$/i, '$1')
    .replace(/\s+/g, ' ').replace(/^[\s|:–-]+|[\s|:–-]+$/g, '')
  const maker = channel.replace(/\s*(-\s*topic|official.*|vevo|channel)\s*$/i, '').trim() || channel
  const [first = '', second = ''] = text.split(/\s+[-–|]\s*|\s*[-–|]\s+/).map((s) => s.trim()).filter(Boolean)
  const name = (s: string) => (s.replace(/\s*\([A-Za-z0-9 .,'’"!?-]+\)\s*$/, '').trim() || s || raw.trim()).slice(0, 120)
  if (!second) return { title: name(first), artist: maker.slice(0, 120), lead: 0 }
  const named = (s: string) => bare(s).length > 1 && bare(channel).includes(bare(s))
  const singerFirst = named(first) !== named(second) ? named(first) : THAI.test(first) !== THAI.test(second) ? THAI.test(second) : !THAI.test(first)
  return singerFirst ? { title: name(second), artist: first.slice(0, 120), lead: 0 } : { title: name(first), artist: second.slice(0, 120), lead: 0 }
}

/** "คาราโอเกะ ซ่อนกลิ่น (Saun-Glin) - PALMY [ Original Karaoke ]" → ซ่อนกลิ่น / PALMY */
export function parseTitle(raw: string, channel: string): Parsed {
  if (channel !== GMM && !/คาราโอเกะ|karaoke/i.test(raw)) return parseSong(raw, channel)
  const lead = channel === GMM ? GMM_LEAD : 0
  const text = unescape(raw)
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
