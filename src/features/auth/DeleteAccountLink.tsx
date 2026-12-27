import { useState } from 'react'
import { flags } from '../../config/flags'
import { TextLink } from '../../ui'
import { AccountDialog } from './AccountDialog'
import { useAuthStore, type AuthStore } from './authStore'

/** "Delete account" link, which asks first (BE-5.4). Renders nothing when sign-in is off. */
export function DeleteAccountLink({ enabled = flags.authEnabled, useStore = useAuthStore }: { enabled?: boolean; useStore?: AuthStore }) {
  const user = useStore((s) => s.user)
  const deleteAccount = useStore((s) => s.deleteAccount)
  const [step, setStep] = useState<'closed' | 'asking' | 'deleting' | 'failed'>('closed')

  if (!enabled || !user) return null
  const close = () => setStep('closed')
  const confirm = async () => {
    setStep('deleting')
    // On success the sign-in page replaces all of this.
    setStep((await deleteAccount()) ? 'closed' : 'failed')
  }

  return (
    <>
      <TextLink size="meta" onClick={() => setStep('asking')}>
        Delete account
      </TextLink>
      <AccountDialog
        open={step === 'asking'}
        title="Delete your account?"
        description={`This permanently deletes the account for ${user.email} and all of its PG Pages. It can't be undone.`}
        onCancel={close}
      >
        <TextLink size="label" onClick={close}>
          Keep my account
        </TextLink>
        <TextLink size="label" onClick={() => void confirm()}>
          Delete forever
        </TextLink>
      </AccountDialog>
      <AccountDialog open={step === 'deleting'} title="Deleting your account…" description="This takes a moment." />
      <AccountDialog
        open={step === 'failed'}
        title="Your account couldn't be deleted"
        description="Check your connection and try again. Your pages are still in this browser."
        onCancel={close}
      >
        <TextLink size="label" onClick={close}>
          Close
        </TextLink>
        <TextLink size="label" onClick={() => void confirm()}>
          Try again
        </TextLink>
      </AccountDialog>
    </>
  )
}
