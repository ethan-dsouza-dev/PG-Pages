import * as Dialog from '@radix-ui/react-dialog'
import type { ReactNode } from 'react'

type AccountDialogProps = {
  open: boolean
  title: string
  description: string
  /** Escape or a click outside. Leave out while work is under way that must not be interrupted. */
  onCancel?: () => void
  /** Buttons, the safest one first; it gets focus. */
  children?: ReactNode
}

/** The alert dialog for signing out and deleting the account. */
export function AccountDialog({ open, title, description, onCancel, children }: AccountDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onCancel?.()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-30 bg-overlay" />
        <Dialog.Content
          role="alertdialog"
          className="fixed top-1/2 left-1/2 z-30 flex w-128 max-w-[90vw] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-panel border-2 border-border-strong bg-surface-panel p-8 font-body text-text"
        >
          <Dialog.Title className="text-section">{title}</Dialog.Title>
          <Dialog.Description className="text-meta">{description}</Dialog.Description>
          {children && <div className="flex flex-wrap justify-end gap-6">{children}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
