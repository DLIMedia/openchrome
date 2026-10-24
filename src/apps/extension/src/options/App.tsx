import { useEffect, useState } from 'react'
import { ConnectionPage } from './ConnectionPage'
import { ActivityPage } from './ActivityPage'
import { PermissionsPage } from './PermissionsPage'
import { AssistantPage } from './AssistantPage'
import { ShortcutsPage } from './ShortcutsPage'
import { DiagnosticsPage } from './DiagnosticsPage'

type Page = 'connection' | 'assistant' | 'permissions' | 'shortcuts' | 'activity' | 'diagnostics'

const PAGES: { id: Page; label: string }[] = [
  { id: 'connection', label: 'Connection' },
  { id: 'assistant', label: 'Assistant' },
  { id: 'permissions', label: 'Permissions' },
  { id: 'shortcuts', label: 'Shortcuts' },
  { id: 'activity', label: 'Activity' },
  { id: 'diagnostics', label: 'Diagnostics' },
]

export function App() {
  const [page, setPage] = useState<Page>(() => (location.hash.slice(1) as Page) || 'connection')
  useEffect(() => {
    history.replaceState(null, '', `#${page}`)
  }, [page])
  return (
    <main style={{ maxWidth: 820, margin: '0 auto', padding: 24 }}>
      <h1>OpenChrome settings</h1>
      <nav className="tabs" role="tablist">
        {PAGES.map((p) => (
          <button key={p.id} role="tab" aria-selected={page === p.id} onClick={() => setPage(p.id)}>
            {p.label}
          </button>
        ))}
      </nav>
      {page === 'connection' && <ConnectionPage />}
      {page === 'assistant' && <AssistantPage />}
      {page === 'permissions' && <PermissionsPage />}
      {page === 'shortcuts' && <ShortcutsPage />}
      {page === 'activity' && <ActivityPage />}
      {page === 'diagnostics' && <DiagnosticsPage />}
    </main>
  )
}
