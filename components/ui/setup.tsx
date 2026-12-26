import { copy } from '@/lib/copy'

/** Shown instead of the app until the two public Supabase values exist. */
export function Setup() {
  return (
    <main className="solo">
      <h1>{copy.setup.title}</h1>
      <p>{copy.setup.line}</p>
      <ul>
        <li><code>NEXT_PUBLIC_SUPABASE_URL</code></li>
        <li><code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code></li>
      </ul>
    </main>
  )
}
