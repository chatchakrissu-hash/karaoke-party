'use client'
import { useRouter } from 'next/navigation'
import { call } from '@/lib/backend'
import { copy } from '@/lib/copy'
import { NameForm } from './NameForm'

/** A room made on the owner's phone. The TV joins it later with the room code. */
export function NewRoom() {
  const router = useRouter()
  const enter = async (name: string) => {
    const code = await call<string>('phone', 'open_room', { p_name: name, p_key: new URLSearchParams(location.search).get('key') })
    router.replace(`/r/${code}`)
  }
  return <NameForm owner line={copy.name.newLine} enter={enter} />
}
