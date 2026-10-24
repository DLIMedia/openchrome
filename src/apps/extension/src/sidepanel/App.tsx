import { useEffect, useRef, useState } from 'react'
import { useAgent } from './useAgent'
import { Transcript } from './Transcript'
import { PromptCard } from '../ui/PromptCard'
import { useConnection } from '../ui/useConnection'
import { currentTab } from './context'
import type { Settings } from '../permissions/types'
import { CommandSuggestions, RecordingBanner, WorkflowDraftCard, useWorkflowRecorder } from './Workflow'

const STATUS_TEXT: Record<string, string> = {
  thinking: 'Thinking…',
  acting: 'Working in the browser…',
  stopped: 'Stopped.',
  max_steps: 'Paused after the step limit.',
}

function useCurrentTab() {
  const [tab, setTab] = useState<chrome.tabs.Tab>()
  useEffect(() => {
    const refresh = () => void currentTab().then(setTab)
    refresh()
    chrome.tabs.onActivated.addListener(refresh)
    chrome.tabs.onUpdated.addListener(refresh)
    return () => {
      chrome.tabs.onActivated.removeListener(refresh)
      chrome.tabs.onUpdated.removeListener(refresh)
    }
  }, [])
  return tab
}

export function App() {
  const agent = useAgent()
  const recorder = useWorkflowRecorder()
  const conn = useConnection()
  const tab = useCurrentTab()
  const [input, setInput] = useState('')
  const [showSessions, setShowSessions] = useState(false)
  const [mode, setMode] = useState<Settings['permissionMode']>()
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void chrome.runtime.sendMessage({ type: 'get_settings' }).then((s: Settings) => setMode(s?.permissionMode))
  }, [])

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [agent.session.messages, agent.prompts, agent.status])

  const submit = () => {
    const text = input.trim()
    if (!text || agent.running) return
    setInput('')
    void agent.send(text)
  }

  return (
    <div className="panel">
      <header className="panel-head">
        <strong>OpenChrome</strong>
        <span className={`dot ${conn?.connected ? 'ok' : 'bad'}`} title={conn?.connected ? 'CLI connected' : 'CLI not connected (only needed for MCP agents)'} />
        <span className="spacer" />
        <button onClick={() => void recorder.start()} disabled={agent.running || recorder.recording} title="Record a workflow by doing it yourself">
          Record
        </button>
        <button onClick={() => setShowSessions(!showSessions)} aria-expanded={showSessions} title="Chat history">
          History
        </button>
        <button onClick={agent.newChat} disabled={agent.running} title="New chat">
          New
        </button>
        <button onClick={() => chrome.runtime.openOptionsPage()} title="Settings" aria-label="Settings">
          ⚙
        </button>
      </header>

      {showSessions && (
        <nav className="sessions" aria-label="Chat history">
          {agent.sessions.length === 0 && <p className="muted">No saved chats yet.</p>}
          {agent.sessions.map((s) => (
            <button
              key={s.id}
              className={s.id === agent.session.id ? 'current' : ''}
              onClick={() => {
                void agent.openSession(s.id)
                setShowSessions(false)
              }}
            >
              <span>{s.title}</span>
              <span className="muted">{new Date(s.updatedAt).toLocaleString()}</span>
            </button>
          ))}
        </nav>
      )}

      {mode === 'skip_all_permission_checks' && <p className="banner slim">Permission checks are off.</p>}
      {recorder.recording && <RecordingBanner onStop={() => void recorder.stop()} busy={recorder.busy} />}

      <main className="panel-body">
        {agent.setupMessage && (
          <section className="card">
            <h2>Set up the assistant</h2>
            <p>{agent.setupMessage}</p>
            <button className="primary" onClick={() => chrome.runtime.openOptionsPage()}>
              Open settings
            </button>
          </section>
        )}
        {agent.session.messages.length === 0 && !agent.setupMessage && (
          <section className="empty muted">
            <p>Ask me to do something on this page or across your tabs.</p>
            <ul>
              <li>Summarize this page</li>
              <li>Fill in this form with my details</li>
              <li>Find the cheapest option and open it</li>
            </ul>
          </section>
        )}
        {recorder.draft && <WorkflowDraftCard draft={recorder.draft} onDone={recorder.clear} />}
        <Transcript messages={agent.session.messages} />
        {agent.prompts.map((p) => (
          <PromptCard key={p.id} id={p.id} prompt={p} onDone={() => agent.dismissPrompt(p.id)} />
        ))}
        {agent.status in STATUS_TEXT && (
          <p className="status muted" data-testid="agent-status" data-status={agent.status}>
            {STATUS_TEXT[agent.status]}
          </p>
        )}
        {agent.status === 'done' && <span data-testid="agent-status" data-status="done" hidden />}
        {agent.error && (
          <p className="error" role="alert" data-testid="agent-error">
            {agent.error}
          </p>
        )}
        <div ref={bottom} />
      </main>

      <footer className="composer">
        <div className="tab-banner muted" title={tab?.url}>
          {tab ? `On: ${tab.title || tab.url}` : 'No tab'}
        </div>
        <CommandSuggestions input={input} onPick={(c) => setInput(`/${c} `)} />
        <textarea
          aria-label="Message"
          placeholder={agent.running ? 'Working…' : 'What should I do? Type / for shortcuts'}
          value={input}
          rows={3}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              submit()
            }
          }}
        />
        <div className="composer-actions">
          {agent.running ? (
            <button className="danger" onClick={agent.stop}>
              Stop
            </button>
          ) : (
            <button className="primary" onClick={submit} disabled={!input.trim()}>
              Send
            </button>
          )}
        </div>
      </footer>
    </div>
  )
}
