import { useEffect, useState } from 'react'
import type { Decision, PromptRequest } from '../permissions/types'

/** A permission prompt, shown in the approval window or inline in the side panel. */
export function PromptCard({ id, prompt: given, onDone }: { id: string; prompt?: PromptRequest; onDone?: () => void }) {
  const [prompt, setPrompt] = useState<PromptRequest | null | undefined>(given)
  const [allSite, setAllSite] = useState(false)

  useEffect(() => {
    if (given) return
    void chrome.runtime.sendMessage({ type: 'get_prompt', id }).then((p: PromptRequest | null) => setPrompt(p))
  }, [id, given])

  const answer = async (decision: Decision) => {
    await chrome.runtime.sendMessage({ type: 'answer_prompt', id, decision })
    onDone?.()
  }

  if (prompt === undefined) return <p className="muted">Loading…</p>
  if (prompt === null) return <p className="muted">This request has already been answered or has expired.</p>

  if (prompt.plan) {
    return (
      <section className="card prompt" aria-label="Plan approval">
        <h2>Approve this plan?</h2>
        <p>{prompt.summary}</p>
        <h3 style={{ fontSize: 13, margin: '10px 0 4px' }}>Sites</h3>
        <ul data-testid="plan-domains">
          {prompt.plan.domains.map((d) => (
            <li key={d}>
              <code>{d}</code>
            </li>
          ))}
        </ul>
        <h3 style={{ fontSize: 13, margin: '10px 0 4px' }}>Steps</h3>
        <ol>
          {prompt.plan.approach.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
        <p className="muted">Approving lets it act on these sites without asking again during this session. Sensitive fields still ask.</p>
        <div className="actions">
          <button onClick={() => void answer('deny')}>Reject</button>
          <button className="primary" onClick={() => void answer('allow_once')}>
            Approve plan
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="card prompt" aria-label="Permission request">
      <h2>Allow this action?</h2>
      <p data-testid="prompt-summary">{prompt.summary}</p>
      {prompt.details.length > 0 && <pre>{prompt.details.join('\n')}</pre>}
      {prompt.reason && <p className="warn">{prompt.reason}</p>}
      {!prompt.onceOnly && (
        <label className="muted" style={{ display: 'block', margin: '8px 0' }}>
          <input type="checkbox" checked={allSite} onChange={(e) => setAllSite(e.target.checked)} /> When always allowing, allow every kind of action on {prompt.domain}
        </label>
      )}
      <div className="actions">
        <button onClick={() => void answer('deny')}>Deny</button>
        <button onClick={() => void answer('allow_once')}>Allow once</button>
        {!prompt.onceOnly && (
          <button className="primary" onClick={() => void answer(allSite ? 'allow_all_always' : 'allow_always')}>
            Always allow on this site
          </button>
        )}
      </div>
    </section>
  )
}
