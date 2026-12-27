'use client'
import { useEffect, useState } from 'react'

/** Built for the Windows program (windows/build.mjs): the database answers at the page's own address. */
export const inProgram = process.env.NEXT_PUBLIC_SUPABASE_URL === '/'

export type Address = { address: string; online: boolean }

/**
 * Where a friend's phone finds this site: what goes into every QR code and invitation. On the web that is this page's
 * own address. The Windows program shows its screen at localhost, which no phone can open, so there the program is
 * asked, again and again: the computer may change Wi-Fi, or its owner may let friends in from the internet.
 */
export function useAddress(): Address {
  const [at, setAt] = useState<Address>({ address: '', online: true })
  useEffect(() => {
    if (!inProgram) return setAt({ address: location.origin, online: true })
    let over = false
    const ask = () => fetch('/local/info', { cache: 'no-store' }).then((r) => r.json() as Promise<Address>)
      .then((a) => { if (!over) setAt((was) => { const address = a.address || location.origin; return was.address === address && was.online === a.online ? was : { address, online: a.online } }) })
      .catch(() => { if (!over) setAt((was) => (was.address ? was : { address: location.origin, online: false })) })
    void ask()
    const timer = setInterval(ask, 5000)
    return () => { over = true; clearInterval(timer) }
  }, [])
  return at
}
