import { useEffect, useState } from 'react'
import type { ActivityEntry } from '../tools/registry'

export function ActivityPage() {
  const [entries, setEntries] = useState<ActivityEntry[]>([])
  useEffect(() => {
    const load = () => void chrome.runtime.sendMessage({ type: 'get_activity' }).then((e: ActivityEntry[]) => setEntries(e ?? []))
    load()
    const timer = setInterval(load, 2000)
    return () => clearInterval(timer)
  }, [])
  return (
    <section className="card">
      <h2>Recent tool calls</h2>
      {entries.length === 0 ? (
        <p className="muted">No tool calls since the extension started.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Time</th>
              <th>Tool</th>
              <th>Source</th>
              <th>Duration</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {[...entries].reverse().map((e, i) => (
              <tr key={i}>
                <td>{new Date(e.at).toLocaleTimeString()}</td>
                <td>
                  <code>{e.tool}</code>
                </td>
                <td>{e.source}</td>
                <td>{e.ms} ms</td>
                <td style={{ color: e.ok ? 'var(--ok)' : 'var(--bad)' }}>{e.ok ? 'ok' : e.error}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
