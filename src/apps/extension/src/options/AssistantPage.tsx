import { useEffect, useState } from 'react'
import { createProvider, getAgentSettings, updateAgentSettings } from '../agent/settings'
import type { AgentSettings, ProviderKind } from '../agent/types'

const PROVIDERS: { id: ProviderKind | ''; label: string }[] = [
  { id: '', label: 'Not set up' },
  { id: 'anthropic', label: 'Anthropic (Claude)' },
  { id: 'openai', label: 'OpenAI-compatible (OpenAI, OpenRouter, Ollama, LM Studio, …)' },
]

export function AssistantPage() {
  const [s, setS] = useState<AgentSettings>()
  const [test, setTest] = useState<string>()

  useEffect(() => {
    void getAgentSettings().then(setS)
  }, [])

  if (!s) return <p className="muted">Loading…</p>

  const set = (patch: Partial<AgentSettings>) => {
    setS({ ...s, ...patch })
    void updateAgentSettings(patch)
    setTest(undefined)
  }

  const runTest = async () => {
    setTest('Testing…')
    const p = createProvider(s)
    if (typeof p === 'string') return setTest(p)
    try {
      const reply = await p.complete!('Reply with the single word OK.', 'Say OK.', 16)
      setTest(`Connected. The model replied: ${reply.trim().slice(0, 60) || '(empty)'}`)
    } catch (err) {
      setTest(`Failed: ${(err as Error).message}`)
    }
  }

  const field = (label: string, value: string, key: keyof AgentSettings, opts: { secret?: boolean; placeholder?: string } = {}) => (
    <label style={{ display: 'block', marginBottom: 10 }}>
      <div>{label}</div>
      <input
        type={opts.secret ? 'password' : 'text'}
        style={{ width: '100%', boxSizing: 'border-box' }}
        value={value}
        placeholder={opts.placeholder}
        autoComplete="off"
        onChange={(e) => set({ [key]: e.target.value } as Partial<AgentSettings>)}
      />
    </label>
  )

  return (
    <>
      <section className="card">
        <h2>Side panel assistant</h2>
        <p className="muted">
          The side panel runs its own agent using a model you choose. Agents connected through MCP (like OpenCode) do not need this. Keys are stored in this browser
          profile only.
        </p>
        <label style={{ display: 'block', marginBottom: 10 }}>
          <div>Model provider</div>
          <select value={s.provider} onChange={(e) => set({ provider: e.target.value as ProviderKind | '' })}>
            {PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        {s.provider === 'anthropic' && (
          <>
            {field('Anthropic API key', s.anthropicKey, 'anthropicKey', { secret: true, placeholder: 'sk-ant-…' })}
            {field('Model', s.anthropicModel, 'anthropicModel')}
          </>
        )}
        {s.provider === 'openai' && (
          <>
            {field('API base URL', s.openaiBaseUrl, 'openaiBaseUrl', { placeholder: 'https://api.openai.com/v1 or http://localhost:11434/v1' })}
            {field('API key (optional for local servers)', s.openaiKey, 'openaiKey', { secret: true })}
            {field('Model', s.openaiModel, 'openaiModel', { placeholder: 'A model with tool calling and vision' })}
          </>
        )}
        {s.provider && (
          <p>
            <button onClick={() => void runTest()}>Test connection</button> {test && <span className="muted">{test}</span>}
          </p>
        )}
      </section>
      <section className="card">
        <h2>Limits</h2>
        <label style={{ display: 'block', marginBottom: 8 }}>
          Maximum steps per request{' '}
          <input type="text" inputMode="numeric" style={{ width: 60 }} value={s.maxSteps} onChange={(e) => set({ maxSteps: Math.max(1, Number(e.target.value) || 40) })} />
        </label>
        <label style={{ display: 'block' }}>
          Screenshots kept in context{' '}
          <input type="text" inputMode="numeric" style={{ width: 60 }} value={s.keepImages} onChange={(e) => set({ keepImages: Math.max(0, Number(e.target.value) || 0) })} />
        </label>
      </section>
    </>
  )
}
