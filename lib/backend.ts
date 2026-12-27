'use client'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { inProgram } from './address'
import { problem } from './problems'

const url = inProgram ? (typeof location === 'undefined' ? '' : location.origin) : process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

/** The TV and a phone are different visitors even inside one browser, so each keeps its own session. */
export type Seat = 'tv' | 'phone'

const clients: Partial<Record<Seat, SupabaseClient>> = {}
const signing: Partial<Record<Seat, Promise<string>>> = {}

export function backend(seat: Seat): SupabaseClient {
  return (clients[seat] ??= createClient(url ?? '', key ?? '', {
    auth: { storageKey: `karaoke-${seat}`, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  }))
}

/** Has this browser been here before? Lets a page ask about old rooms without signing in everyone who only looks. */
export const known = (seat: Seat) => localStorage.getItem(`karaoke-${seat}`) !== null

/** Signs in without an account the first time, then returns the same visitor id for as long as the browser keeps it. */
export function signIn(seat: Seat): Promise<string> {
  return (signing[seat] ??= (async () => {
    const { auth } = backend(seat)
    const { data } = await auth.getSession()
    if (data.session) return data.session.user.id
    const made = await auth.signInAnonymously()
    if (made.error || !made.data.user) throw problem(made.error)
    return made.data.user.id
  })().catch((e: unknown) => {
    delete signing[seat]
    throw e
  }))
}

/** Calls one of the database functions. Everything the app changes goes through here. */
export async function call<T = null>(seat: Seat, fn: string, args: Record<string, unknown> = {}, again = true): Promise<T> {
  await signIn(seat)
  const { data, error } = await backend(seat).rpc(fn, args)
  if (error && again && (error.code === 'PGRST301' || error.code === 'PGRST303')) {
    // The visit this browser remembers is not accepted any more. Renewing it keeps the same person;
    // only if that fails too do they start over as someone new, rather than being locked out for good.
    const { auth } = backend(seat)
    if ((await auth.refreshSession()).error) await auth.signOut({ scope: 'local' })
    delete signing[seat]
    return call(seat, fn, args, false)
  }
  if (error) throw problem(error)
  return data as T
}

export async function token(seat: Seat): Promise<string> {
  await signIn(seat)
  return (await backend(seat).auth.getSession()).data.session?.access_token ?? ''
}
