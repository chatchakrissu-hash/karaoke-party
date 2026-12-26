'use client'

type YtPlayer = {
  loadVideoById(o: { videoId: string; startSeconds?: number }): void
  playVideo(): void; pauseVideo(): void; stopVideo(): void; seekTo(s: number, ahead: boolean): void
  getCurrentTime(): number; getDuration(): number; getPlayerState(): number; destroy(): void
  unloadModule?(name: string): void
}
type YtApi = { Player: new (el: HTMLElement, o: Record<string, unknown>) => YtPlayer }
type YtWindow = Window & { YT?: YtApi; onYouTubeIframeAPIReady?: () => void }

export const PLAYING = 1
export const PAUSED = 2
export const BUFFERING = 3

let api: Promise<YtApi> | null = null
function loadApi(): Promise<YtApi> {
  return (api ??= new Promise((resolve, reject) => {
    const w = window as YtWindow
    if (w.YT?.Player) return resolve(w.YT)
    w.onYouTubeIframeAPIReady = () => { if (w.YT) resolve(w.YT) }
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.onerror = () => { api = null; s.remove(); reject(new Error('youtube')) }
    document.head.append(s)
  }))
}

/** One YouTube player that lives as long as the TV page. Commands given before it is ready are kept. */
export class Player {
  private yt: YtPlayer | null = null
  private wanted: { video: string; at: number; paused: boolean } | null = null
  private dead = false

  constructor(host: HTMLElement, private readonly on: { ended(): void; playing(): void; halted(): void; refused(): void; offline(): void }) {
    const slot = document.createElement('div')           // YouTube swaps this element for its iframe, so React must not own it
    host.append(slot)
    loadApi().then((YT) => {
      if (this.dead) return
      const p = new YT.Player(slot, {
        width: '100%', height: '100%', playerVars: { controls: 0, rel: 0, playsinline: 1, iv_load_policy: 3 },
        events: {
          onReady: () => { this.yt = p; const w = this.wanted; if (w) this.load(w.video, w.at, w.paused) },
          onStateChange: (e: { data: number }) => { if (e.data === 0) this.on.ended(); if (e.data === PLAYING) {
            p.unloadModule?.('captions')                   // machine-made captions would sit on top of the clip's own lyrics
            this.on.playing()
          }
          if (e.data === 2) this.on.halted() },
          onError: () => this.on.refused(),
        },
      })
    }).catch(() => { if (!this.dead) this.on.offline() })
  }

  load(video: string, at = 0, paused = false) {
    this.wanted = { video, at, paused }
    if (!this.yt) return
    this.yt.loadVideoById({ videoId: video, startSeconds: at })
    if (paused) this.yt.pauseVideo()
  }
  play() { if (this.wanted) this.wanted.paused = false; this.yt?.playVideo() }
  pause() { if (this.wanted) this.wanted.paused = true; this.yt?.pauseVideo() }
  seek(s: number) { if (this.wanted) this.wanted.at = s; this.yt?.seekTo(s, true) }
  stop() { this.wanted = null; this.yt?.stopVideo() }
  get time() { return this.yt?.getCurrentTime?.() ?? 0 }
  get length() { return this.yt?.getDuration?.() ?? 0 }
  get state() { return this.yt?.getPlayerState?.() ?? -1 }
  destroy() { this.dead = true; this.yt?.destroy(); this.yt = null }
}
