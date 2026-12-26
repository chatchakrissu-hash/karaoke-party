'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { call, signIn } from '@/lib/backend'
import { copy } from '@/lib/copy'
import { problem } from '@/lib/problems'
import { fillScreen, freeScreen, keepScreen } from '@/lib/screen'
import type { Room } from '@/lib/useRoom'
import { Sheet } from '@/components/ui/sheet'

/** The owner's own phone becomes the room's screen: plugged into a television, mirrored to one, or simply stood on the table. */
export function ScreenSheet({ room, close }: { room: Room; close: () => void }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const open = async () => {
    setBusy(true)
    fillScreen(true)                                      // allowed only while the press is fresh, so before asking the database
    try {
      if (room.tv) await call('phone', 'release_tv', { p_room: room.id })
      const id = await call<string>('tv', 'attach_tv', { p_code: room.code })
      keepScreen({ id, claim: '', code: room.code, tv: await signIn('tv') })
      router.push('/tv')                                  // same page load, so the press still counts and the clip may play with sound
    } catch (e) { freeScreen(); toast.error(problem(e).message); setBusy(false) }
  }
  return (
    <Sheet title={copy.own.use} line={copy.own.line} onClose={close}>
      <ol className="steps">{copy.own.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      {room.tv && <p className="sub mb-3">{copy.own.moving}</p>}
      <button className="btn" onClick={open} disabled={busy}>{busy ? copy.own.opening : copy.own.open}</button>
    </Sheet>
  )
}
