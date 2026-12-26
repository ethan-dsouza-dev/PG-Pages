import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/global.css'
import App from './App.tsx'
import { flags } from './config/flags'
import { createDexieRepository, DB_NAME } from './data/persistence/dexieRepository'
import { useAuthStore } from './features/auth'
import { startAccountSave } from './store/accountSave'
import { startLocalSave } from './store/localSave'

// Loads saved pages into the store, then saves changes (specs/local-save-functionality.md).
// With sign-in on, each account has its own database (specs/backend-functionality.md BE-5.1).
if (flags.authEnabled) {
  startAccountSave({ auth: useAuthStore, openRepository: (userId) => createDexieRepository(`${DB_NAME}-${userId}`) })
} else {
  startLocalSave({ repository: createDexieRepository() })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
