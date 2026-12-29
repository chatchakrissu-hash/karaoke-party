import 'server-only'

/** Comma-separated YouTube Data API v3 keys for automatic rotation when a key hits its daily quota. */
export const youtubeApiKeys = () =>
  (process.env.YOUTUBE_API_KEY ?? '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean)

/** Searching YouTube works via Innertube without a YouTube API key; it only needs a backend address. */
export const searchOn = () => Boolean(process.env.KARAOKE_BACKEND || process.env.NEXT_PUBLIC_SUPABASE_URL)
