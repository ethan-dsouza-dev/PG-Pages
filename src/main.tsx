import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/global.css'
import App from './App.tsx'
import { flags } from './config/flags'
import { createDexieRepository, DB_NAME } from './data/persistence/dexieRepository'
import { supabase } from './data/supabaseClient'
import { createSupabasePages } from './data/sync/supabasePages'
import { createSync } from './data/sync/syncEngine'
import { useAuthStore } from './features/auth'
import { startAccountSave } from './store/accountSave'
import { startLocalSave } from './store/localSave'

// Loads saved pages into the store, then saves changes (specs/local-save-functionality.md).
// With sign-in on, each account has its own database, kept in step with Supabase
// (specs/backend-functionality.md §4, BE-5.1).
if (flags.authEnabled) {
  const accounts = startAccountSave({
    auth: useAuthStore,
    open: (userId, onStatus) => {
      const name = `${DB_NAME}-${userId}`
      const store = createDexieRepository(name)
      if (!supabase) return { repository: store }
      const remote = createSupabasePages(supabase, userId)
      return { repository: store, online: { store, sync: createSync({ store, remote, onStatus, lockName: `${name}-sync` }) } }
    },
  })
  useAuthStore.setState({ beforeSignOut: accounts.leave, removeLocalCopy: accounts.forget })
} else {
  startLocalSave({ repository: createDexieRepository() })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
