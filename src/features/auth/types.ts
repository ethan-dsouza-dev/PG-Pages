/** The signed-in person, as far as the PG Page needs to know. */
export type AuthUser = {
  id: string
  name: string
  email: string
}

/**
 * Where sign-in actually happens. The UI only talks to this interface, so other
 * providers can be added later without touching the pages (LP-2.6, BE-2.2).
 */
export interface AuthProvider {
  /**
   * The saved session, if any. Also finishes a sign-in when the browser has just
   * come back from Google; rejects, with a message safe to show, if that failed.
   */
  restoreSession(): Promise<AuthUser | null>
  /**
   * Starts sign-in. A redirecting provider leaves the page, so the result arrives
   * through `onChange` or the next `restoreSession`. Rejects with a message safe to show.
   */
  signInWithGoogle(): Promise<void>
  signOut(): Promise<void>
  /** Deletes the signed-in account and everything it has online (BE-5.4). Rejects if it may still exist. */
  deleteAccount(): Promise<void>
  /** Fires on sign-in, sign-out (also from another tab) and an ended session. Returns an unsubscribe function. */
  onChange(listener: (user: AuthUser | null) => void): () => void
}
