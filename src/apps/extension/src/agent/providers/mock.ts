import type { ModelRequest, Provider, StreamEvent } from '../types'

// Scripted provider for deterministic tests. The script lives in
// chrome.storage.local "mockScript": each entry is one model turn. Requests are
// recorded in "mockLog" so tests can inspect prompts and tool results.

export interface MockTurn {
  text?: string
  toolCalls?: { name: string; input: Record<string, unknown> }[]
  /** Milliseconds to wait before answering (to test Stop). */
  delayMs?: number
}

/** Replaces "{{ref:<text>}}" with the ref of the newest tool-result line containing <text>. */
function resolveRefs(value: unknown, messages: ModelRequest['messages']): unknown {
  if (typeof value === 'string') {
    const m = /^\{\{ref:(.+)\}\}$/.exec(value)
    if (!m) return value
    for (const msg of [...messages].reverse())
      for (const b of msg.content)
        if (b.type === 'tool_result')
          for (const c of b.content)
            if (c.type === 'text')
              for (const line of c.text.split('\n')) if (line.includes(m[1])) return /\[(ref_\d+)\]/.exec(line)?.[1] ?? /^(ref_\d+)/.exec(line)?.[1] ?? value
    return value
  }
  if (Array.isArray(value)) return value.map((v) => resolveRefs(v, messages))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveRefs(v, messages)]))
  return value
}

export function mockProvider(): Provider {
  let callSeq = 0
  return {
    id: 'mock',
    async *stream(req: ModelRequest): AsyncIterable<StreamEvent> {
      const data = await chrome.storage.local.get(['mockScript', 'mockLog'])
      const script = (data.mockScript as MockTurn[] | undefined) ?? []
      const log = (data.mockLog as unknown[] | undefined) ?? []
      log.push({ system: req.system, messages: req.messages, tools: req.tools.map((t) => t.name) })
      const turn = script.shift() ?? { text: 'Mock script finished.' }
      await chrome.storage.local.set({ mockScript: script, mockLog: log })
      if (turn.delayMs) {
        await new Promise<void>((resolve, reject) => {
          const t = setTimeout(resolve, turn.delayMs)
          req.signal?.addEventListener('abort', () => {
            clearTimeout(t)
            reject(new DOMException('Aborted', 'AbortError'))
          })
        })
      }
      if (turn.text) {
        for (const word of turn.text.split(/(?<= )/)) yield { type: 'text', text: word }
      }
      for (const call of turn.toolCalls ?? []) {
        const input = resolveRefs(call.input, req.messages) as Record<string, unknown>
        yield { type: 'tool_use', block: { type: 'tool_use', id: `mock_${++callSeq}`, name: call.name, input } }
      }
      yield { type: 'done', stopReason: turn.toolCalls?.length ? 'tool_use' : 'end_turn' }
    },
    async complete(_system, prompt) {
      const data = await chrome.storage.local.get(['mockComplete', 'mockLog'])
      const log = (data.mockLog as unknown[] | undefined) ?? []
      log.push({ complete: prompt.slice(0, 2000) })
      await chrome.storage.local.set({ mockLog: log })
      // "{{ref:<text>}}" resolves against the prompt (the page element list).
      return String(data.mockComplete ?? '').replace(/\{\{ref:([^}]+)\}\}/g, (whole, text: string) => {
        const line = prompt.split('\n').find((l) => l.includes(text))
        return /\[(ref_\d+)\]/.exec(line ?? '')?.[1] ?? whole
      })
    },
  }
}
