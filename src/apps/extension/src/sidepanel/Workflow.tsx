import { useEffect, useState } from 'react'
import type { WorkflowDraft } from '../shortcuts/recorder'
import type { Shortcut } from '../shortcuts/store'
import { currentTab } from './context'

/** Record a workflow by doing it yourself, then save it as a shortcut. */
export function useWorkflowRecorder() {
  const [recording, setRecording] = useState(false)
  const [draft, setDraft] = useState<WorkflowDraft>()
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void chrome.runtime.sendMessage({ type: 'workflow_status' }).then((s: { recording: boolean }) => setRecording(Boolean(s?.recording)))
  }, [])

  const start = async () => {
    const tab = await currentTab()
    if (tab?.id === undefined) return
    setDraft(undefined)
    await chrome.runtime.sendMessage({ type: 'workflow_start', tabId: tab.id })
    setRecording(true)
  }

  const stop = async () => {
    setBusy(true)
    try {
      setDraft(await chrome.runtime.sendMessage({ type: 'workflow_stop' }))
    } finally {
      setRecording(false)
      setBusy(false)
    }
  }

  return { recording, draft, busy, start, stop, clear: () => setDraft(undefined) }
}

export function RecordingBanner({ onStop, busy }: { onStop: () => void; busy: boolean }) {
  return (
    <div className="banner recording" role="status" data-testid="recording-banner">
      <span className="rec-dot" aria-hidden /> Recording your actions in this tab. Do the task once, then stop.
      <button className="danger" onClick={onStop} disabled={busy}>
        {busy ? 'Writing workflow…' : 'Stop recording'}
      </button>
    </div>
  )
}

export function WorkflowDraftCard({ draft, onDone }: { draft: WorkflowDraft; onDone: () => void }) {
  const [name, setName] = useState(draft.name)
  const [command, setCommand] = useState(draft.command)
  const [prompt, setPrompt] = useState(draft.prompt)
  const [error, setError] = useState<string>()

  const save = async () => {
    const r: { shortcut?: Shortcut; error?: string } = await chrome.runtime.sendMessage({ type: 'save_shortcut', shortcut: { name, command, prompt, isWorkflow: true } })
    if (r.error) setError(r.error)
    else onDone()
  }

  return (
    <section className="card" aria-label="New workflow" data-testid="workflow-draft">
      <h2>Save this workflow</h2>
      {draft.steps.length === 0 ? (
        <p className="muted">No actions were recorded.</p>
      ) : (
        <details>
          <summary className="muted">{draft.steps.length} recorded steps</summary>
          <ol>
            {draft.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </details>
      )}
      <label className="field">
        Name
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        Command
        <input type="text" value={command} onChange={(e) => setCommand(e.target.value)} />
      </label>
      <label className="field">
        Instructions
        <textarea rows={8} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      </label>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button onClick={onDone}>Discard</button>
        <button className="primary" onClick={() => void save()} disabled={!name.trim() || !prompt.trim()}>
          Save as /{command || '…'}
        </button>
      </div>
    </section>
  )
}

/** Suggests saved shortcuts while typing "/". */
export function CommandSuggestions({ input, onPick }: { input: string; onPick: (command: string) => void }) {
  const [all, setAll] = useState<Shortcut[]>([])
  useEffect(() => {
    void chrome.runtime.sendMessage({ type: 'list_shortcuts' }).then((s: Shortcut[]) => setAll(s ?? []))
  }, [])
  const m = /^\/([a-z0-9-]*)$/i.exec(input.trim())
  if (!m) return null
  const matches = all.filter((s) => s.command.startsWith(m[1].toLowerCase())).slice(0, 6)
  if (matches.length === 0) return <div className="suggestions muted">No shortcut matches. Save shortcuts in Settings or record a workflow.</div>
  return (
    <div className="suggestions" role="listbox" aria-label="Shortcuts">
      {matches.map((s) => (
        <button key={s.id} role="option" aria-selected={false} onClick={() => onPick(s.command)}>
          <code>/{s.command}</code> <span className="muted">{s.name}</span>
        </button>
      ))}
    </div>
  )
}
