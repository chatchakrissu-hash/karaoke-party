'use client'
import * as Dialog from '@radix-ui/react-dialog'
import { createContext, useContext, type ReactNode } from 'react'

/** The part of the page without the clip. Whatever slides up or covers the page stays inside it: nothing may lie on a YouTube player. */
export const Place = createContext<HTMLElement | null>(null)
/** Is this phone the room's screen, with its pages beside the stage? */
export const Beside = createContext(false)

/** Everything that asks a question on a phone slides up from the bottom. Focus and Escape are handled by Radix. */
export function Sheet({ title, line, quiet = false, onClose, children }: { title: string; line?: string; quiet?: boolean; onClose: () => void; children: ReactNode }) {
  const place = useContext(Place)
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose() }}>
      <Dialog.Portal container={place}>
        <Dialog.Overlay className="bg" />
        <Dialog.Content className="sheet" {...(line ? {} : { 'aria-describedby': undefined })}>
          <Dialog.Title asChild><h2 className={quiet ? 'sr-only' : undefined}>{title}</h2></Dialog.Title>
          {line && <Dialog.Description className="sub">{line}</Dialog.Description>}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
