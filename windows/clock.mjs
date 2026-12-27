// The countdown to the New Year follows the database's clock, and here the database is this computer.
// A computer whose clock is wrong would celebrate at the wrong moment, so the time is asked from the internet
// and everything in this process, the database included, then reads the corrected clock.
const real = Date.now.bind(Date)
let shift = 0
Date.now = () => real() + shift

const ASK = ['https://www.gstatic.com/generate_204', 'https://www.cloudflare.com/cdn-cgi/trace']
const NEAR = 2500                                                         // the answer carries whole seconds: closer than this, this computer's own clock is the better one

/** How far this computer's clock is behind the internet's, in milliseconds. null: nobody answered. */
export async function askTime(sites = ASK) {
  for (const site of sites) {
    try {
      const from = real(), r = await fetch(site, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(4000) })
      const said = Date.parse(r.headers.get('date') ?? '')
      if (said) return Math.round(said + 500 - (from + real()) / 2)
    } catch { /* the next one */ }
  }
  return null
}

/** Sets the clock right. Returns the correction now in use. */
export async function setClock(sites) {
  const off = await askTime(sites)
  if (off !== null) shift = Math.abs(off) < NEAR ? 0 : off
  return shift
}
