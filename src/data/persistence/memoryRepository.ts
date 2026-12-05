import type { LoadedData, PageRepository, SaveChange, Settings, StoredPage } from './types'

/**
 * An in-memory `PageRepository` for tests. `saves` records every save, and
 * `failNextSave`/`failLoad` simulate storage errors (LS-6).
 */
export function createMemoryRepository(initial: Partial<LoadedData> = {}) {
  const pages = new Map<string, StoredPage>((initial.pages ?? []).map((p) => [p.id, structuredClone(p)]))
  let settings: Partial<Settings> = { ...initial.settings }
  const listeners = new Set<() => void>()

  const control = {
    saves: [] as SaveChange[],
    failLoad: false,
    failNextSave: false,
    /** Simulates another tab saving. */
    emitExternalChange: () => listeners.forEach((l) => l()),
    stored: (): LoadedData => ({ pages: [...pages.values()].sort((a, b) => a.order - b.order), settings, skipped: 0 }),
  }

  const repository: PageRepository = {
    async load() {
      if (repo.failLoad) throw new Error('Storage unavailable')
      return structuredClone(repo.stored())
    },
    async save(change) {
      if (repo.failNextSave) {
        repo.failNextSave = false
        throw new Error('Quota exceeded')
      }
      repo.saves.push(structuredClone(change))
      for (const p of change.pages) pages.set(p.id, structuredClone(p))
      settings = { ...settings, ...structuredClone(change.settings) }
    },
    onExternalChange(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }

  // The flags live on the returned object so tests can flip them.
  const repo = Object.assign(repository, control)
  return repo
}
