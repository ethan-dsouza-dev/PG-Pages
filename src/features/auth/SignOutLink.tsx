import * as Dialog from '@radix-ui/react-dialog'
import { flags } from '../../config/flags'
import { TextLink } from '../../ui'
import { useAuthStore, type AuthStore } from './authStore'

/**
 * "Sign out (name)" link. Renders nothing when sign-in is off. Pages upload
 * first; if they can't, the user chooses what to do (BE-5.3).
 */
export function SignOutLink({ enabled = flags.authEnabled, useStore = useAuthStore }: { enabled?: boolean; useStore?: AuthStore }) {
  const user = useStore((s) => s.user)
  const leaving = useStore((s) => s.leaving)
  const signOut = useStore((s) => s.signOut)
  const staySignedIn = useStore((s) => s.staySignedIn)

  if (!enabled || !user) return null
  const stuck = leaving === 'stuck'
  return (
    <>
      <TextLink size="meta" onClick={() => void signOut()}>
        {`Sign out (${user.name})`}
      </TextLink>
      {/* Modal while saving too, so nothing changes between the upload and clearing this browser. */}
      <Dialog.Root open={leaving !== 'no'} onOpenChange={(open) => !open && stuck && staySignedIn()}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-30 bg-overlay" />
          <Dialog.Content
            role="alertdialog"
            className="fixed top-1/2 left-1/2 z-30 flex w-128 max-w-[90vw] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-panel border-2 border-border-strong bg-surface-panel p-8 font-body text-text"
          >
            <Dialog.Title className="text-section">{stuck ? "Your latest changes aren't saved online" : 'Signing out…'}</Dialog.Title>
            <Dialog.Description className="text-meta">
              {stuck
                ? "They couldn't be uploaded just now. If you sign out anyway, they stay in this browser and upload the next time you sign in here."
                : 'Saving your pages online first.'}
            </Dialog.Description>
            {stuck && (
              <div className="flex flex-wrap justify-end gap-6">
                <TextLink size="label" onClick={staySignedIn}>
                  Stay signed in
                </TextLink>
                <TextLink size="label" onClick={() => void signOut({ anyway: true })}>
                  Sign out anyway
                </TextLink>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}
