import { flags } from '../../config/flags'
import { TextLink } from '../../ui'
import { AccountDialog } from './AccountDialog'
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
  return (
    <>
      <TextLink size="meta" onClick={() => void signOut()}>
        {`Sign out (${user.name})`}
      </TextLink>
      {/* Modal while saving too, so nothing changes between the upload and clearing this browser. */}
      <AccountDialog open={leaving === 'saving'} title="Signing out…" description="Saving your pages online first." />
      <AccountDialog
        open={leaving === 'stuck'}
        title="Your latest changes aren't saved online"
        description="They couldn't be uploaded just now. If you sign out anyway, they stay in this browser and upload the next time you sign in here."
        onCancel={staySignedIn}
      >
        <TextLink size="label" onClick={staySignedIn}>
          Stay signed in
        </TextLink>
        <TextLink size="label" onClick={() => void signOut({ anyway: true })}>
          Sign out anyway
        </TextLink>
      </AccountDialog>
    </>
  )
}
