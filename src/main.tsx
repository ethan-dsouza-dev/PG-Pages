import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/global.css'
import App from './App.tsx'
import { createDexieRepository } from './data/persistence/dexieRepository'
import { startLocalSave } from './store/localSave'

// Loads saved pages into the store, then saves changes (specs/local-save-functionality.md).
startLocalSave({ repository: createDexieRepository() })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
