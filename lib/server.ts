import 'server-only'

/** Searching YouTube needs its key and the secret key that stores the results. Without them the button is not shown. */
export const searchOn = () => Boolean(process.env.YOUTUBE_API_KEY && process.env.SUPABASE_SECRET_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL)
