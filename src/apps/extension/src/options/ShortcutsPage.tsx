import { useCallback, useEffect, useState } from 'react'
import type { Frequency, Schedule, Shortcut } from '../shortcuts/store'

const send = <T,>(msg: object) => chrome.runtime.sendMessage(msg) as Promise<T>
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

type Draft = Omit<Shortcut, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }

const EMPTY: Draft = { name: '', command: '', prompt: '', isWorkflow: false }

function Editor({ initial, onClose }: { initial: Draft; onClose: () => void }) {
  const [d, setD] = useState<Draft>(initial)
  const [error, setError] = useState<string>()
  const schedule: Schedule = d.schedule ?? { enabled: false, frequency: 'daily', time: '09:00' }
  const setSchedule = (patch: Partial<Schedule>) => setD({ ...d, schedule: { ...schedule, ...patch } })

  const save = async () => {
    const r = await send<{ error?: string }>({ type: 'save_shortcut', shortcut: d })
    if (r.error) setError(r.error)
    else onClose()
  }

  return (
    <section className="card" aria-label="Edit shortcut">
      <h2>{d.id ? 'Edit shortcut' : 'New shortcut'}</h2>
      <label className="field">
        Name
        <input type="text" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
      </label>
      <label className="field">
        Command (type /command in the side panel)
        <input type="text" value={d.command} placeholder="weekly-report" onChange={(e) => setD({ ...d, command: e.target.value })} />
      </label>
      <label className="field">
        Instructions
        <textarea rows={8} value={d.prompt} onChange={(e) => setD({ ...d, prompt: e.target.value })} />
      </label>
      <fieldset style={{ border: '1px solid var(--border)', borderRadius: 6 }}>
        <legend>Schedule</legend>
        <label>
          <input type="checkbox" checked={schedule.enabled} onChange={(e) => setSchedule({ enabled: e.target.checked })} /> Run automatically
        </label>
        {schedule.enabled && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <select aria-label="Frequency" value={schedule.frequency} onChange={(e) => setSchedule({ frequency: e.target.value as Frequency })}>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </select>
            {schedule.frequency === 'weekly' && (
              <select aria-label="Weekday" value={schedule.weekday ?? 1} onChange={(e) => setSchedule({ weekday: Number(e.target.value) })}>
                {WEEKDAYS.map((w, i) => (
                  <option key={w} value={i}>
                    {w}
                  </option>
                ))}
              </select>
            )}
            {schedule.frequency === 'yearly' && (
              <input type="text" aria-label="Month" style={{ width: 60 }} placeholder="month" value={schedule.month ?? 1} onChange={(e) => setSchedule({ month: Number(e.target.value) || 1 })} />
            )}
            {(schedule.frequency === 'monthly' || schedule.frequency === 'yearly') && (
              <input type="text" aria-label="Day of month" style={{ width: 60 }} placeholder="day" value={schedule.day ?? 1} onChange={(e) => setSchedule({ day: Number(e.target.value) || 1 })} />
            )}
            <input type="time" aria-label="Time" value={schedule.time} onChange={(e) => setSchedule({ time: e.target.value })} />
            <input type="text" aria-label="Start page" style={{ flex: 1, minWidth: 200 }} placeholder="Start page (optional), e.g. https://example.com" value={schedule.startUrl ?? ''} onChange={(e) => setSchedule({ startUrl: e.target.value })} />
          </div>
        )}
        <p className="muted">Scheduled runs use the assistant model from the Assistant tab and run while Chrome is open.</p>
      </fieldset>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button onClick={onClose}>Cancel</button>
        <button className="primary" onClick={() => void save()} disabled={!d.name.trim() || !d.prompt.trim()}>
          Save
        </button>
      </div>
    </section>
  )
}

export function ShortcutsPage() {
  const [all, setAll] = useState<Shortcut[]>([])
  const [editing, setEditing] = useState<Draft>()
  const [status, setStatus] = useState<string>()
  const load = useCallback(async () => setAll(await send<Shortcut[]>({ type: 'list_shortcuts' })), [])

  useEffect(() => {
    void load()
  }, [load])

  if (editing) return <Editor initial={editing} onClose={() => (setEditing(undefined), void load())} />

  return (
    <section className="card">
      <h2>Shortcuts and workflows</h2>
      <p className="muted">Saved prompts you can run with /command in the side panel. Record a workflow from the side panel's Record button.</p>
      {all.length === 0 ? (
        <p className="muted">No shortcuts yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Command</th>
              <th>Name</th>
              <th>Schedule</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {all.map((s) => (
              <tr key={s.id}>
                <td>
                  <code>/{s.command}</code>
                </td>
                <td>
                  {s.name}
                  {s.isWorkflow && <span className="muted"> (recorded)</span>}
                </td>
                <td>{s.schedule?.enabled ? `${s.schedule.frequency} at ${s.schedule.time}${s.schedule.nextRun ? ` — next ${new Date(s.schedule.nextRun).toLocaleString()}` : ''}` : '—'}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button onClick={() => setEditing(s)}>Edit</button>{' '}
                  <button
                    onClick={() => {
                      setStatus(`Running /${s.command}…`)
                      void send<{ summary: string }>({ type: 'run_shortcut', id: s.id }).then((r) => setStatus(`/${s.command}: ${r.summary}`))
                    }}
                  >
                    Run now
                  </button>{' '}
                  <button className="danger" onClick={() => void send({ type: 'delete_shortcut', id: s.id }).then(load)}>
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {status && <p className="muted">{status}</p>}
      <p>
        <button className="primary" onClick={() => setEditing({ ...EMPTY })}>
          New shortcut
        </button>
      </p>
    </section>
  )
}
