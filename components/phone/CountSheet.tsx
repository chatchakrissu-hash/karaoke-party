'use client'
import { useEffect, useState } from 'react'
import { copy } from '@/lib/copy'
import { nextNewYear, timeLeft } from '@/lib/newyear'
import type { Room } from '@/lib/useRoom'
import { Sheet } from '@/components/ui/sheet'
import type { Act } from './Phone'

/** The owner's hand on the countdown: put it on the room's screen and wait, or try it out. */
export function CountSheet({ room, act, serverNow, close }: { room: Room; act: Act; serverNow: () => number; close: () => void }) {
  const [left, setLeft] = useState(() => nextNewYear(serverNow()) - serverNow())
  const [busy, setBusy] = useState(false)
  useEffect(() => { const t = setInterval(() => setLeft(nextNewYear(serverNow()) - serverNow()), 1000); return () => clearInterval(t) }, [serverNow])
  const set = async (standby: boolean, test: boolean, done: string) => { setBusy(true); const ok = await act('set_countdown', { p_room: room.id, p_standby: standby, p_test: test }, done); setBusy(false); if (ok) close() }
  const { days, clock } = timeLeft(left), up = Boolean(room.standby), trying = Boolean(room.countTo)
  return (
    <Sheet title={copy.count.title} line={copy.count.auto} onClose={close}>
      <p className="untilnow" role="timer">{days > 0 && <span>{copy.count.days(days)}</span>}<b>{clock}</b></p>
      {up
        ? <button className="btn" disabled={busy} onClick={() => set(false, false, copy.count.closed)}>{copy.count.closeOnScreen}</button>
        : <button className="btn" disabled={busy || trying} onClick={() => set(true, false, copy.count.opened)}>{copy.count.standby}</button>}
      <p className="sub mt-1.5">{up ? copy.count.waiting : copy.count.standbyLine}</p>
      {trying
        ? <button className="btn alt mt-4" disabled={busy} onClick={() => set(up, false, copy.count.stopped)}>{copy.count.stop}</button>
        : <button className="btn alt mt-4" disabled={busy} onClick={() => set(up, true, copy.count.started)}>{copy.count.test}</button>}
      <p className="sub mt-1.5">{copy.count.testLine}</p>
    </Sheet>
  )
}
