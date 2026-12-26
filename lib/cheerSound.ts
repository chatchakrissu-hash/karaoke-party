import type { Cheer } from './copy'

/**
 * The sound of each cheer, made from arithmetic instead of recordings: nothing to download on a slow
 * connection and nobody's recording to ask permission for. `cheerWave` is plain numbers so it can be
 * tested without a browser; `CheerSound` plays it on the TV.
 */

const TAU = Math.PI * 2

/** The same "random" numbers every time, so a sound is the same in the test and at the party. */
function dice(seed: number) {
  let a = seed
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

/** Keeps what is near one pitch (band), below it (low) or above it (high). */
function filter(kind: 'band' | 'low' | 'high', hz: number, q: number, rate: number) {
  const w = (TAU * Math.min(hz, rate * 0.45)) / rate, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al
  const b = kind === 'band' ? [al, 0, -al] : kind === 'low' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : [(1 + c) / 2, -1 - c, (1 + c) / 2]
  const [b0, b1, b2] = b as [number, number, number]
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  return (x: number) => { const y = (b0 * x + b1 * x1 + b2 * x2 + 2 * c * y1 - (1 - al) * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; return y }
}

type Track = { out: Float32Array; rate: number; rnd: () => number }
const add = (t: Track, i: number, v: number) => { if (i >= 0 && i < t.out.length) t.out[i]! += v }

/** Many hands: each clap is three quick slaps and a short tail, scattered so they never line up. */
function hands(t: Track, from: number, length: number, n: number, gain: number) {
  for (let k = 0; k < n; k++) {
    const at = from + t.rnd() ** 1.25 * length, loud = gain * (0.35 + t.rnd() * 0.65) * (1 - (0.75 * (at - from)) / length)
    const f = filter('band', 900 + t.rnd() * 1500, 1.3, t.rate), start = Math.floor(at * t.rate)
    for (let i = 0; i < 0.09 * t.rate; i++) {
      const s = i / t.rate
      const slap = Math.exp(-(s % 0.009) / 0.0018) * (s < 0.018 ? 0.7 : 0) + (s >= 0.018 ? Math.exp(-(s - 0.018) / 0.016) : 0)
      add(t, start + i, f((t.rnd() * 2 - 1) * slap) * loud)
    }
  }
}

/** A few friends calling at once: voices sliding up, wobbling, then dropping away. High and thin it is a scream, low and round a long "whoa". */
function voices(t: Track, from: number, low: number, high: number, mouth: readonly [number, number, number], length: number) {
  for (let v = 0; v < 9; v++) {
    const base = low + t.rnd() * (high - low), late = from + t.rnd() * 0.2, wob = 5.5 + t.rnd() * 3, turn = t.rnd() * TAU, long = length + t.rnd() * 0.35
    const shape = [filter('band', mouth[0], 2.5, t.rate), filter('band', mouth[1], 4, t.rate), filter('band', mouth[2], 5, t.rate)], air = filter('band', 3200, 0.8, t.rate)
    let phase = t.rnd()
    for (let i = 0; i < long * t.rate; i++) {
      const s = i / t.rate, end = Math.max(0, (s - (long - 0.5)) / 0.5)
      const hz = base * (0.72 + 0.38 * Math.min(1, s / 0.16)) * (1 - 0.28 * end) * (1 + 0.025 * Math.sin(TAU * wob * s + turn))
      phase = (phase + hz / t.rate) % 1
      const saw = phase * 2 - 1, breath = air(t.rnd() * 2 - 1) * 0.5
      const loud = Math.min(1, s / 0.07) * (1 - end) ** 1.4
      add(t, Math.floor(late * t.rate) + i, (shape[0]!(saw) + shape[1]!(saw) * 1.5 + shape[2]!(saw) + breath) * loud * 0.3)
    }
  }
}

/** A struck piece of metal or glass: a few pure tones dying away, the high ones first. */
function ring(t: Track, at: number, tones: readonly number[], decay: number, gain: number) {
  tones.forEach((hz, k) => {
    const d = decay / (1 + k * 0.45), g = gain / (1 + k * 0.7)
    for (let i = 0; i < Math.min(d * 7, 3) * t.rate; i++) { const s = i / t.rate; add(t, Math.floor(at * t.rate) + i, Math.sin(TAU * hz * s) * Math.exp(-s / d) * Math.min(1, s / 0.002) * g) }
  })
}

/** Up it goes, bang, and the sparks crackle down. */
function rocket(t: Track) {
  let phase = 0
  for (let i = 0; i < 0.55 * t.rate; i++) { const s = i / t.rate, u = s / 0.55; phase += (650 * 3.6 ** u) / t.rate; add(t, i, Math.sin(TAU * phase) * 0.22 * Math.min(1, s / 0.05) * (1 - u ** 6) * (0.8 + 0.2 * Math.sin(TAU * 24 * s))) }
  const low = filter('low', 620, 0.8, t.rate), bang = Math.floor(0.6 * t.rate); phase = 0
  for (let i = 0; i < 1.1 * t.rate; i++) { const s = i / t.rate; phase += (46 + 80 * Math.exp(-s / 0.07)) / t.rate; add(t, bang + i, Math.sin(TAU * phase) * Math.exp(-s / 0.26) * 0.9 + low(t.rnd() * 2 - 1) * Math.exp(-s / 0.2) * 1.5) }
  for (let k = 0; k < 110; k++) {
    const u = t.rnd(), start = Math.floor((0.72 + u * 1.35) * t.rate), f = filter('high', 2400 + t.rnd() * 2600, 0.8, t.rate), g = (0.12 + t.rnd() * 0.34) * (1 - 0.8 * u), d = 0.002 + t.rnd() * 0.005
    for (let i = 0; i < d * 6 * t.rate; i++) add(t, start + i, f(t.rnd() * 2 - 1) * Math.exp(-i / t.rate / d) * g)
  }
}

/** Ha ha ha: short breaths with an open mouth, each a little lower than the last. */
function laughing(t: Track) {
  for (let v = 0; v < 4; v++) {
    const base = 210 + v * 62 + t.rnd() * 20, late = v * 0.045
    for (let k = 0; k < 7; k++) {
      const shape = [filter('band', 780, 4, t.rate), filter('band', 1250, 5, t.rate), filter('band', 2600, 6, t.rate)], start = Math.floor((late + k * 0.17) * t.rate), hz = base * (1.18 - k * 0.055)
      let phase = 0
      for (let i = 0; i < 0.13 * t.rate; i++) {
        const s = i / t.rate; phase = (phase + (hz * (1 + 0.12 * Math.exp(-s / 0.03))) / t.rate) % 1
        const x = (phase * 2 - 1) * Math.min(1, s / 0.02) + (t.rnd() * 2 - 1) * 0.5 * Math.exp(-s / 0.02)
        add(t, start + i, (shape[0]!(x) + shape[1]!(x) * 0.8 + shape[2]!(x) * 0.5) * Math.sin(Math.PI * Math.min(1, s / 0.13)) * (1 - k * 0.09))
      }
    }
  }
}

/** Brass: several bright notes together, opening as they start. */
function brass(t: Track, at: number, notes: readonly number[], length: number, gain: number) {
  for (const hz of notes) for (const off of [0.997, 1.003]) {
    const soft = filter('low', 2600, 0.9, t.rate); let phase = t.rnd()
    for (let i = 0; i < length * t.rate; i++) { const s = i / t.rate; phase = (phase + (hz * off) / t.rate) % 1; add(t, Math.floor(at * t.rate) + i, soft(phase * 2 - 1) * Math.min(1, s / 0.025) * Math.min(1, (length - s) / 0.12) * gain) }
  }
}

/** One hit on a long drum: a deep open tone, or a dry slap near the rim. */
function beat(t: Track, at: number, deep: boolean) {
  const f = filter('band', deep ? 500 : 1900, 1, t.rate); let phase = 0
  for (let i = 0; i < 0.5 * t.rate; i++) {
    const s = i / t.rate; phase += (deep ? 88 + 60 * Math.exp(-s / 0.03) : 310 + 120 * Math.exp(-s / 0.01)) / t.rate
    add(t, Math.floor(at * t.rate) + i, Math.sin(TAU * phase) * Math.exp(-s / (deep ? 0.16 : 0.04)) + f(t.rnd() * 2 - 1) * Math.exp(-s / 0.012) * (deep ? 0.5 : 1.6))
  }
}

/** A drop of water going up in pitch. */
function drop(t: Track, at: number, from: number, to: number) {
  let phase = 0
  for (let i = 0; i < 0.12 * t.rate; i++) { const u = i / (0.12 * t.rate); phase += (from + (to - from) * u) / t.rate; add(t, Math.floor(at * t.rate) + i, Math.sin(TAU * phase) * Math.sin(Math.PI * u)) }
}

export type Sound = Cheer | 'fever' | 'say'
const CHING = [2093, 3310, 4710, 6240, 7890] as const      // small Thai hand cymbals: tones that do not belong to one chord
const IH = [1250, 2900, 3700] as const, OH = [520, 920, 2500] as const
const MAKE: Record<Sound, { seconds: number; peak: number; fill: (t: Track) => void }> = {
  clap: { seconds: 2, peak: 0.85, fill: (t) => hands(t, 0, 1.75, 85, 1) },
  shout: { seconds: 1.9, peak: 0.7, fill: (t) => voices(t, 0, 620, 1040, IH, 1.25) },
  heart: { seconds: 1.8, peak: 0.6, fill: (t) => [1318.5, 1661.2, 1975.5, 2637].forEach((hz, i) => ring(t, i * 0.1, [hz, hz * 2, hz * 3.01], 0.32, 0.5)) },
  firework: { seconds: 2.4, peak: 0.9, fill: rocket },
  malai: { seconds: 2.4, peak: 0.75, fill: (t) => { ring(t, 0, CHING, 0.4, 0.5); ring(t, 0.3, CHING, 0.05, 0.6); ring(t, 0.6, CHING, 0.5, 0.55); hands(t, 0.6, 1.4, 45, 0.45) } },
  rose: { seconds: 1.8, peak: 0.5, fill: (t) => [784, 988, 1175, 1568, 1976, 2349].forEach((hz, i) => ring(t, i * 0.075, [hz, hz * 2], 0.4, 0.5)) },
  glow: { seconds: 2.2, peak: 0.65, fill: (t) => voices(t, 0, 290, 470, OH, 1.5) },
  toast: { seconds: 1.5, peak: 0.6, fill: (t) => { for (const at of [0, 0.19]) ring(t, at, [2637, 5390, 7110, 9320], 0.22, 0.6); const f = filter('high', 6500, 0.7, t.rate); for (let i = 0; i < 1.2 * t.rate; i++) add(t, i, f(t.rnd() * 2 - 1) * 0.07 * Math.exp(-i / t.rate / 0.4)) } },
  crown: { seconds: 1.7, peak: 0.65, fill: (t) => { brass(t, 0, [392, 523, 659], 0.15, 0.2); brass(t, 0.2, [392, 523, 659], 0.15, 0.2); brass(t, 0.4, [523, 659, 784, 1047], 1.1, 0.22) } },
  laugh: { seconds: 1.6, peak: 0.7, fill: laughing },
  drum: { seconds: 1.9, peak: 0.85, fill: (t) => { ([[0, 0], [0.17, 0], [0.34, 1], [0.68, 0], [0.85, 1], [1.19, 1]] as const).forEach(([at, deep]) => beat(t, at, Boolean(deep))); ring(t, 0.34, CHING, 0.12, 0.16); ring(t, 1.19, CHING, 0.35, 0.18) } },
  gold: { seconds: 1.4, peak: 0.55, fill: (t) => { for (let k = 0; k < 11; k++) { const hz = 2700 + t.rnd() * 2300; ring(t, k * 0.075 + t.rnd() * 0.05, [hz, hz * 1.51, hz * 2.37], 0.09, 0.45) } } },
  encore: { seconds: 1.8, peak: 0.85, fill: (t) => { for (const at of [0, 0.32, 0.64, 0.8, 0.96, 1.28]) hands(t, at, 0.035, 16, 0.8) } },
  fever: { seconds: 3.4, peak: 0.9, fill: (t) => { rocket(t); brass(t, 0.62, [523, 659, 784, 1047], 0.3, 0.3); brass(t, 0.98, [587, 740, 880, 1175], 1.5, 0.32); voices(t, 0.7, 620, 1040, IH, 1.9); hands(t, 0.9, 2.2, 90, 0.7) } },
  say: { seconds: 0.4, peak: 0.5, fill: (t) => { drop(t, 0, 420, 900); drop(t, 0.13, 640, 1300) } },
}

export const SOUNDS = Object.keys(MAKE) as Sound[]
export const CHEERS = SOUNDS.filter((k): k is Cheer => k !== 'fever' && k !== 'say')

/** One cheer as numbers between -1 and 1. */
export function cheerWave(kind: Sound, rate: number): Float32Array<ArrayBuffer> {
  const { seconds, peak, fill } = MAKE[kind], out = new Float32Array(Math.floor(seconds * rate))
  fill({ out, rate, rnd: dice(727) })
  let top = 0
  for (const v of out) top = Math.max(top, Math.abs(v))
  const fade = 0.03 * rate                                    // no click where it is cut off
  for (let i = 0; i < out.length; i++) out[i]! *= (peak / top) * Math.min(1, (out.length - i) / fade)
  return out
}

/** Plays cheers over the clip. Browsers stay silent until someone has clicked the page once, the same as for the clip itself. */
export class CheerSound {
  private readonly ctx: AudioContext | null
  private readonly out: AudioNode | null = null
  private readonly made: Partial<Record<Sound, AudioBuffer>> = {}
  private playing = 0

  constructor() {
    let ctx: AudioContext | null = null
    try { ctx = new AudioContext() } catch { /* a machine without sound still shows the cheers */ }
    this.ctx = ctx
    if (!ctx) return
    const together = ctx.createDynamicsCompressor(), volume = ctx.createGain()     // twelve people at once must not hurt anyone's ears
    volume.gain.value = 0.55
    volume.connect(together).connect(ctx.destination)
    this.out = volume
  }

  /** Call from a click. */
  unlock() { if (this.ctx?.state === 'suspended') void this.ctx.resume().catch(() => {}) }

  /** Makes one sound ahead of time, so the first cheer of the night is not late. */
  prepare(kind: Sound): AudioBuffer | null {
    if (!this.ctx) return null
    const had = this.made[kind]
    if (had) return had
    const wave = cheerWave(kind, this.ctx.sampleRate), b = this.ctx.createBuffer(1, wave.length, this.ctx.sampleRate)
    b.copyToChannel(wave, 0)
    return (this.made[kind] = b)
  }

  play(kind: Sound) {
    this.unlock()
    if (this.ctx?.state !== 'running' || !this.out || this.playing >= 6) return    // never saved up for later: a late cheer is noise
    const source = this.ctx.createBufferSource()
    source.buffer = this.prepare(kind)
    source.playbackRate.value = 0.94 + Math.random() * 0.12                        // two in a row should not sound copied
    source.connect(this.out)
    this.playing++
    source.onended = () => { this.playing-- }
    source.start()
  }

  close() { void this.ctx?.close().catch(() => {}) }
}
