import 'server-only'

/** Comma-separated YouTube Data API v3 keys for automatic rotation when a key hits its daily quota. */
export const youtubeApiKeys = () =>
  (process.env.YOUTUBE_API_KEY ?? '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean)

/** Searching YouTube needs at least one key and the secret key that stores the results. Without them the button is not shown. */
export const searchOn = () => Boolean(youtubeApiKeys().length && process.env.SUPABASE_SECRET_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL)
