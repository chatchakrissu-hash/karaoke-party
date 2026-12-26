/** False until the two public Supabase values are filled in; pages then show setup steps instead of failing. */
export const ready = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
