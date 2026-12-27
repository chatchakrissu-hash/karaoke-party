'use client'
import { useContext, useEffect, useState, type FormEvent, type MouseEvent, type RefObject } from 'react'
import { useRouter } from 'next/navigation'
import { useTheme } from 'next-themes'
import { Download, LogOut, Moon, PartyPopper, Pencil, Sun, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { inProgram, useAddress } from '@/lib/address'
import { copyText } from '@/lib/clip'
import { copy } from '@/lib/copy'
import { sings, type Clock, type Room } from '@/lib/useRoom'
import { Beside, Sheet } from '@/components/ui/sheet'
import { Qr } from '@/components/ui/bits'
import { useInstall } from '@/components/ui/install'
import { Tile } from '@/components/ui/tile'
import { CountSheet } from './CountSheet'
import type { Act, Page } from './Phone'
import { Remote } from './Remote'
import { ScreenSheet } from './ScreenSheet'

export function VoteSheet({ name, send, close }: { name: string; send: (n: number) => Promise<void>; close: () => void }) {
  const [busy, setBusy] = useState(false)
  useEffect(() => { navigator.vibrate?.(200) }, [])             // the phone may be lying on the table
  return (
    <Sheet title={copy.vote.title(name)} line={copy.vote.line} onClose={close}>
      <div className="votes">{copy.vote.points.map(([n, t]) => <button key={n} disabled={busy} onClick={async () => { setBusy(true); await send(n); setBusy(false) }}>{t}<b>{n}</b></button>)}</div>
    </Sheet>
  )
}

/** The remote control in a frame at the top, everything else in a grid under it. */
export function MoreSheet({ room, me, act, clock, serverNow, go: open, close, left }: { room: Room; me: string; act: Act; clock: RefObject<Clock>; serverNow: () => number; go: (p: Page) => void; close: () => void; left: () => void }) {
  const router = useRouter()
  const { resolvedTheme, setTheme } = useTheme()
  const [step, setStep] = useState<'menu' | 'name' | 'leave' | 'invite' | 'swap' | 'own' | 'count'>('menu')
  const mine = room.members.find((m) => m.id === me)?.name ?? ''
  const [name, setName] = useState(mine)
  const [busy, setBusy] = useState(false)
  const install = useInstall(), { address } = useAddress()
  const beside = useContext(Beside)                             // this phone is the screen already
  const host = room.owner === me, may = host || (room.tv !== null && sings(room.current, me)), dark = resolvedTheme === 'dark'
  const run = async (fn: string, args: Record<string, unknown>, done?: string) => { setBusy(true); const ok = await act(fn, args, done); setBusy(false); if (ok) close(); return ok }

  if (install.steps) return install.steps                      // instead of the menu, not on top of it; closing it returns here
  if (step === 'name') {
    const save = (e: FormEvent) => { e.preventDefault(); void run('rename_me', { p_room: room.id, p_name: name }, copy.more.renamed) }
    return (
      <Sheet title={copy.more.rename} onClose={close}>
        <form onSubmit={save} noValidate>
          <label htmlFor="newName">{copy.more.newName}</label>
          <input id="newName" className="in mb-4" value={name} maxLength={16} onChange={(e) => setName(e.target.value)} />
          <button className="btn" disabled={busy || !name.trim()}>{copy.more.save}</button>
        </form>
      </Sheet>
    )
  }
  if (step === 'invite') {
    const link = address && `${address}/r/${room.code}`
    const send = async (e: MouseEvent<HTMLButtonElement>) => {
      const near = e.currentTarget
      if (navigator.share) { try { await navigator.share({ title: copy.app, text: copy.more.shareText(room.code), url: link }) } catch { /* closed without sending */ } return }
      if (await copyText(link, near)) { toast(copy.more.copied); close() } else toast(copy.more.copyBy)
    }
    return (
      <Sheet title={copy.more.invite} line={copy.more.inviteLine} onClose={close}>
        <Qr text={link} label={copy.more.invite} />
        <p className="bigcode">{room.code}</p>
        {inProgram && <p className="sub mb-3 select-text break-all text-center">{link}</p>}
        <button className="btn" disabled={!link} onClick={send}>{copy.more.share}</button>
      </Sheet>
    )
  }
  if (step === 'count') return <CountSheet room={room} act={act} serverNow={serverNow} close={close} />
  if (step === 'own') return <ScreenSheet room={room} close={close} />
  if (step === 'swap') {
    return (
      <Sheet title={beside ? copy.own.stopAsk : copy.more.swapAsk} line={beside ? copy.own.stopLine(room.code) : copy.more.swapLine(room.code)} onClose={close}>
        <button className="btn mt-4" disabled={busy} onClick={() => run('release_tv', { p_room: room.id }, beside ? copy.own.stopped : copy.more.swapped)}>{beside ? copy.own.stop : copy.more.swapTv}</button>
        {!beside && <button className="btn alt mt-2.5" disabled={busy} onClick={() => setStep('own')}>{copy.own.use}</button>}
        <button className="btn alt mt-2.5" onClick={close}>{copy.lyrics.cancel}</button>
      </Sheet>
    )
  }
  if (step === 'leave') {
    const go = async () => { if (await run(host ? 'close_room' : 'leave_room', { p_room: room.id }) && !host) { left(); router.push('/') } }
    return (
      <Sheet title={host ? copy.more.closeAsk : copy.more.leaveAsk} line={host ? copy.more.closeLine : copy.more.leaveLine} onClose={close}>
        <button className="btn mt-4" onClick={close}>{copy.more.stay}</button>
        <button className="btn alt mt-2.5" onClick={go} disabled={busy}>{host ? copy.more.close : copy.more.leave}</button>
      </Sheet>
    )
  }
  const offer = install.view !== null && install.view !== 'installed', counts = host && room.tv !== null
  const first = (3 - Number(offer) - Number(counts)) as 1 | 2 | 3
  return (
    <Sheet title={copy.nav.more} quiet={may} onClose={close}>
      {may && <Remote room={room} me={me} act={act} clock={clock} go={open} close={close} swap={() => setStep('swap')} own={host && !beside ? () => setStep('own') : undefined} />}
      <div className="tiles">
        <Tile icon={UserPlus} tone="yellow" label={first === 1 ? copy.more.inviteShort : copy.more.invite} note={first === 1 ? undefined : room.code} span={first} onClick={() => setStep('invite')} />
        {counts && <Tile icon={PartyPopper} tone="yellow" label={copy.count.open} onClick={() => setStep('count')} />}
        {offer && <Tile icon={Download} tone="teal" label={copy.more.app} onClick={install.start} />}
        <Tile icon={dark ? Sun : Moon} tone="plain" label={dark ? copy.more.light : copy.more.dark} onClick={() => setTheme(dark ? 'light' : 'dark')} />
        <Tile icon={Pencil} tone="plain" label={copy.more.rename} onClick={() => setStep('name')} />
        <Tile icon={LogOut} tone="red" label={host ? copy.more.close : copy.more.leave} onClick={() => setStep('leave')} />
      </div>
    </Sheet>
  )
}
