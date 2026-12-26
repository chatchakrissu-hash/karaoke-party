'use client'
import type { RefObject } from 'react'
import { ListMusic, Plus } from 'lucide-react'
import { copy } from '@/lib/copy'
import { singers, type Clock, type Room, type Song } from '@/lib/useRoom'
import { Sheet } from '@/components/ui/sheet'
import { Tile } from '@/components/ui/tile'
import type { Act, Page } from './Phone'
import { Remote } from './Remote'

/** What opens when the owner or the singer taps the song at the top. */
export function Controls({ song, go, close, ...rest }: { room: Room; me: string; song: Song; act: Act; clock: RefObject<Clock>; go: (p: Page) => void; close: () => void }) {
  const leave = (p: Page) => { close(); go(p) }
  const n = rest.room.queue.length
  return (
    <Sheet title={song.title} line={singers(song)} onClose={close}>
      <Remote {...rest} go={go} close={close} named={false} />
      <div className="tiles two">
        <Tile icon={ListMusic} tone="teal" label={copy.ctl.queue} note={n ? copy.ctl.inQueue(n) : undefined} onClick={() => leave('queue')} />
        <Tile icon={Plus} tone="yellow" label={copy.ctl.add} onClick={() => leave('add')} />
      </div>
    </Sheet>
  )
}
