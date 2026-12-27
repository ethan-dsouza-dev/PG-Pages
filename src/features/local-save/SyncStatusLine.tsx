import { useSyncStatus } from '../../store/accountSave'

const TEXT = {
  saved: 'Saved',
  saving: 'Saving…',
  offline: 'Offline, will sync later',
  failed: "Couldn't sync, will try again",
  outdated: 'Reload to get the latest version',
} as const

/** A quiet line saying whether the user's pages are saved online (BE-4.8). Nothing without an account. */
export function SyncStatusLine() {
  const status = useSyncStatus()
  return status && <span>{TEXT[status]}</span>
}
