'use client'
import { useRouter } from 'next/navigation'
import { call } from '@/lib/backend'
import { copy } from '@/lib/copy'
import { problem } from '@/lib/problems'
import type { Room } from '@/lib/useRoom'
import { NameForm } from './NameForm'

/** The first QR code leads here. Its secret sits after the # so it never reaches a server log. */
export function Claim() {
  const router = useRouter()
  const enter = async (name: string) => {
    const token = location.hash.slice(1)
    if (!/^[0-9a-f-]{36}$/.test(token)) throw problem({ message: 'CLAIM_USED' })
    const id = await call<string>('phone', 'claim_room', { p_token: token, p_name: name })
    const { code } = await call<Room>('phone', 'room_state', { p_room: id })
    router.replace(`/r/${code}`)
  }
  return <NameForm owner line={copy.name.ownerLine} enter={enter} />
}
