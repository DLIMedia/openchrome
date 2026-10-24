import { useCallback, useEffect, useState } from 'react'

interface Diagnostics {
  extensionVersion: string
  extensionId: string
  userAgent: string
  connection: { connected: boolean; lastError?: string; hostVersion?: string; clients: Record<string, string> }
  settings: { permissionMode: string }
  attachedTabs: { tabId: number; url: string }[]
  pendingPrompts: number
  recording: { recording: boolean; steps: number }
  alarms: { name: string; scheduledTime: number }[]
  tools: Record<string, { calls: number; errors: number; avgMs: number }>
  recentErrors: { at: number; tool: string; error?: string }[]
}

export function DiagnosticsPage() {
  const [d, setD] = useState<Diagnostics>()
  const [copied, setCopied] = useState(false)
  const load = useCallback(async () => setD(await chrome.runtime.sendMessage({ type: 'get_diagnostics' })), [])

  useEffect(() => {
    void load()
    const t = setInterval(() => void load(), 3000)
    return () => clearInterval(t)
  }, [load])

  if (!d) return <p className="muted">Loading…</p>
  const tools = Object.entries(d.tools).sort((a, b) => b[1].calls - a[1].calls)

  return (
    <>
      <section className="card">
        <h2>Health</h2>
        <table>
          <tbody>
            <tr>
              <td>Native host</td>
              <td data-testid="diag-connection">
                <span className={`dot ${d.connection.connected ? 'ok' : 'bad'}`} />
                {d.connection.connected ? `connected (CLI v${d.connection.hostVersion})` : `not connected${d.connection.lastError ? `: ${d.connection.lastError}` : ''}`}
              </td>
            </tr>
            <tr>
              <td>MCP clients</td>
              <td>{Object.values(d.connection.clients).join(', ') || 'none'}</td>
            </tr>
            <tr>
              <td>Extension</td>
              <td>
                v{d.extensionVersion} <code>{d.extensionId}</code>
              </td>
            </tr>
            <tr>
              <td>Permission mode</td>
              <td>{d.settings.permissionMode}</td>
            </tr>
            <tr>
              <td>Pending permission prompts</td>
              <td>{d.pendingPrompts}</td>
            </tr>
            <tr>
              <td>Workflow recording</td>
              <td>{d.recording.recording ? `on (${d.recording.steps} steps)` : 'off'}</td>
            </tr>
            <tr>
              <td>Scheduled shortcuts</td>
              <td>{d.alarms.filter((a) => a.name.startsWith('shortcut:')).length}</td>
            </tr>
          </tbody>
        </table>
      </section>
      <section className="card">
        <h2>Debugger sessions</h2>
        {d.attachedTabs.length === 0 ? (
          <p className="muted">OpenChrome is not attached to any tab.</p>
        ) : (
          <ul>
            {d.attachedTabs.map((t) => (
              <li key={t.tabId}>
                Tab {t.tabId}: {t.url}
              </li>
            ))}
          </ul>
        )}
        <button onClick={() => void chrome.runtime.sendMessage({ type: 'detach_all' }).then(load)} disabled={d.attachedTabs.length === 0}>
          Detach from all tabs
        </button>
      </section>
      <section className="card">
        <h2>Tool performance (this session)</h2>
        {tools.length === 0 ? (
          <p className="muted">No tool calls yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Tool</th>
                <th>Calls</th>
                <th>Errors</th>
                <th>Average</th>
              </tr>
            </thead>
            <tbody>
              {tools.map(([name, t]) => (
                <tr key={name}>
                  <td>
                    <code>{name}</code>
                  </td>
                  <td>{t.calls}</td>
                  <td style={{ color: t.errors ? 'var(--bad)' : undefined }}>{t.errors}</td>
                  <td>{t.avgMs} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {d.recentErrors.length > 0 && (
          <>
            <h3 style={{ fontSize: 13 }}>Recent errors</h3>
            <pre>{d.recentErrors.map((e) => `${new Date(e.at).toLocaleTimeString()} ${e.tool}: ${e.error}`).join('\n')}</pre>
          </>
        )}
      </section>
      <p>
        <button
          onClick={() => {
            void navigator.clipboard.writeText(JSON.stringify(d, null, 2)).then(() => setCopied(true))
          }}
        >
          {copied ? 'Copied' : 'Copy diagnostics for a bug report'}
        </button>{' '}
        <span className="muted">
          For CLI-side checks run <code>openchrome doctor</code>.
        </span>
      </p>
    </>
  )
}
