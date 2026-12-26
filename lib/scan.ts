/** A room code as it is typed: six characters, upper case. */
export const looksRight = (code: string) => /^[A-Z2-9]{6}$/.test(code)

export type Scan = { code: string } | { claim: string }

/**
 * What a QR code means to us, or null when it is somebody else's. The TV shows two kinds: the one
 * friends scan (/r/CODE) and the first one, which makes whoever scans it the owner (/claim#secret).
 * Only the code or the secret is taken from it, never the address, so a stray QR code cannot send anyone elsewhere.
 */
export function readScan(text: string): Scan | null {
  const t = text.trim()
  const code = (/^https?:\/\/[^/]+\/r\/([^/?#]+)\/?(?:[?#].*)?$/i.exec(t)?.[1] ?? t).toUpperCase()
  if (looksRight(code)) return { code }
  const claim = /^https?:\/\/[^/]+\/claim\/?#([0-9a-f-]{36})$/i.exec(t)?.[1]
  return claim ? { claim: claim.toLowerCase() } : null
}
