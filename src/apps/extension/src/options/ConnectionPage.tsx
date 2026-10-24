import { useConnection } from '../ui/useConnection'

export function ConnectionPage() {
  const conn = useConnection()
  const clients = Object.entries(conn?.clients ?? {})
  return (
    <>
      <section className="card">
        <h2>Status</h2>
        <p>
          <span className={`dot ${conn?.connected ? 'ok' : 'bad'}`} />
          {conn?.connected ? `Connected to the OpenChrome native host (v${conn.hostVersion ?? '?'})` : 'Not connected to the OpenChrome native host'}
        </p>
        {!conn?.connected && conn?.lastError && (
          <p className="muted">
            Last error: <code>{conn.lastError}</code>
          </p>
        )}
        {conn?.connected && (
          <p className="muted">{clients.length === 0 ? 'No MCP clients connected.' : `MCP clients: ${clients.map(([, name]) => name).join(', ')}`}</p>
        )}
        <button onClick={() => void chrome.runtime.sendMessage({ type: 'reconnect' })}>Reconnect</button>
      </section>
      <section className="card">
        <h2>Setup</h2>
        <ol>
          <li>
            Install the CLI and register the native host:
            <pre>openchrome install</pre>
          </li>
          <li>
            Add OpenChrome to OpenCode (the <code>mcp</code> section of <code>opencode.json</code>):
            <pre>{`"openchrome": { "type": "local", "command": ["openchrome", "mcp"], "enabled": true }`}</pre>
          </li>
          <li>
            Check everything:
            <pre>openchrome doctor</pre>
          </li>
        </ol>
        <p className="muted">
          Extension ID: <code>{chrome.runtime.id}</code>
        </p>
      </section>
    </>
  )
}
