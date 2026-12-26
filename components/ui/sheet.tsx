'use client'
import * as Dialog from '@radix-ui/react-dialog'
import type { ReactNode } from 'react'

/** Everything that asks a question on a phone slides up from the bottom. Focus and Escape are handled by Radix. */
export function Sheet({ title, line, quiet = false, onClose, children }: { title: string; line?: string; quiet?: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose() }}>
      <Dialog.Portal>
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
