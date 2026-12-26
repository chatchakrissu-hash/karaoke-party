'use client'
import { useEffect, useRef, useState } from 'react'
import { copy } from '@/lib/copy'
import { Problem, problem } from '@/lib/problems'
import { readScan, type Scan } from '@/lib/scan'
import { Sheet } from '@/components/ui/sheet'

/** Why the camera did not open, by the name the browser gives it. */
const REFUSED: Record<string, string> = {
  NotAllowedError: 'CAMERA_BLOCKED', SecurityError: 'CAMERA_BLOCKED',
  NotFoundError: 'CAMERA_NONE', OverconstrainedError: 'CAMERA_NONE',
  NotReadableError: 'CAMERA_BUSY', AbortError: 'CAMERA_BUSY',
}

/** Points the camera at the QR code on the TV. The picture is read on the phone and goes nowhere. */
export function ScanSheet({ found, close }: { found: (scan: Scan) => void; close: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const tell = useRef(found)
  useEffect(() => { tell.current = found }, [found])
  const [on, setOn] = useState(false)
  const [wrong, setWrong] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let over = false, timer: ReturnType<typeof setTimeout>, stream: MediaStream | undefined
    const release = () => { over = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()) }
    const fail = (code: string) => { if (over) return; release(); setOn(false); setError(new Problem(code).message) }

    const run = async () => {
      if (!navigator.mediaDevices?.getUserMedia) return fail('CAMERA_NONE')
      const reader = import('jsqr').then((m) => m.default, () => null)          // fetched while the person is answering the camera question
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } })
        const el = video.current
        if (over || !el) return release()
        stream.getVideoTracks()[0]!.onended = () => fail('CAMERA_BUSY')          // another app took the camera
        el.srcObject = stream
        await el.play()
      } catch (e) { return fail(REFUSED[(e as Error).name] ?? problem(e).code) }
      const read = await reader
      if (over) return
      if (!read) return fail('OFFLINE')
      setOn(true)

      const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
      let near = true
      const look = () => {
        const el = video.current
        if (over || !el) return
        // Only the square on screen is read. Turn by turn: all of it made smaller, for a QR code up close,
        // then its middle at full detail, for one across the room.
        const side = Math.min(el.videoWidth, el.videoHeight), from = near ? side : side / 2, to = Math.round(Math.min(from, 720))
        near = !near
        if (to) {
          pen.canvas.width = pen.canvas.height = to
          pen.drawImage(el, (el.videoWidth - from) / 2, (el.videoHeight - from) / 2, from, from, 0, 0, to, to)
          const text = read(pen.getImageData(0, 0, to, to).data, to, to, { inversionAttempts: 'dontInvert' })?.data
          const scan = text ? readScan(text) : null
          if (scan) { release(); return tell.current(scan) }
          if (text) setWrong(true)
        }
        timer = setTimeout(look, 80)
      }
      look()
    }
    void run()
    return release
  }, [attempt])

  return (
    <Sheet title={copy.scan.title} line={copy.scan.line} onClose={close}>
      {error ? (
        <>
          <p className="err my-3" role="alert">{error}</p>
          <button className="btn" onClick={() => { setError(''); setWrong(false); setAttempt((n) => n + 1) }}>{copy.gone.retry}</button>
        </>
      ) : (
        <>
          <div className="cam" data-on={on}><video ref={video} playsInline muted aria-label={copy.scan.title} /></div>
          <p className="sub camline" role="status">{wrong ? copy.scan.wrong : on ? copy.scan.on : copy.scan.opening}</p>
        </>
      )}
      <button className="btn alt mt-2.5" onClick={close}>{copy.scan.close}</button>
    </Sheet>
  )
}
