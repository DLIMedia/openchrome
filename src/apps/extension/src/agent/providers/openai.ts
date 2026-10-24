import { parseSSE } from '../sse'
import { ProviderError, type Message, type ModelRequest, type Provider, type StreamEvent } from '../types'

// OpenAI-compatible Chat Completions (OpenAI, OpenRouter, Ollama, LM Studio,
// vLLM, ...). Tool results cannot carry images, so screenshots from a tool are
// sent in a follow-up user message.

export function toOpenAIMessages(system: string, messages: Message[]): unknown[] {
  const out: unknown[] = [{ role: 'system', content: system }]
  for (const m of messages) {
    if (m.role === 'assistant') {
      const text = m.content.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join('')
      const calls = m.content.filter((b) => b.type === 'tool_use')
      out.push({
        role: 'assistant',
        content: text || null,
        ...(calls.length
          ? { tool_calls: calls.map((c: any) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.input) } })) }
          : {}),
      })
      continue
    }
    const images: unknown[] = []
    const userParts: unknown[] = []
    for (const b of m.content) {
      if (b.type === 'tool_result') {
        const text = b.content.filter((c) => c.type === 'text').map((c) => (c as { text: string }).text).join('\n')
        for (const c of b.content) if (c.type === 'image') images.push({ type: 'image_url', image_url: { url: `data:${c.mimeType};base64,${c.data}` } })
        out.push({ role: 'tool', tool_call_id: b.toolUseId, content: (b.isError ? 'ERROR: ' : '') + (text || '(no text)') })
      } else if (b.type === 'text') userParts.push({ type: 'text', text: b.text })
      else if (b.type === 'image') userParts.push({ type: 'image_url', image_url: { url: `data:${b.mimeType};base64,${b.data}` } })
    }
    if (images.length) out.push({ role: 'user', content: [{ type: 'text', text: 'Images returned by the tool calls above:' }, ...images] })
    if (userParts.length) out.push({ role: 'user', content: userParts })
  }
  return out
}

export function openAIBody(req: ModelRequest, model: string, stream: boolean): Record<string, unknown> {
  return {
    model,
    stream,
    max_tokens: req.maxTokens,
    messages: toOpenAIMessages(req.system, req.messages),
    ...(req.tools.length
      ? { tools: req.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.inputSchema } })) }
      : {}),
    ...(stream ? { stream_options: { include_usage: true } } : {}),
  }
}

export async function* openAIEvents(records: AsyncIterable<{ event: string; data: string }>): AsyncIterable<StreamEvent> {
  const calls = new Map<number, { id: string; name: string; args: string }>()
  let stopReason = 'end_turn'
  let usage: { inputTokens?: number; outputTokens?: number } | undefined
  for await (const rec of records) {
    if (rec.data === '[DONE]') break
    let d: any
    try {
      d = JSON.parse(rec.data)
    } catch {
      continue
    }
    if (d.error) throw new ProviderError(d.error.message ?? 'Provider error')
    if (d.usage) usage = { inputTokens: d.usage.prompt_tokens, outputTokens: d.usage.completion_tokens }
    const choice = d.choices?.[0]
    if (!choice) continue
    const delta = choice.delta ?? {}
    if (delta.content) yield { type: 'text', text: delta.content }
    for (const tc of delta.tool_calls ?? []) {
      const idx = tc.index ?? 0
      const cur = calls.get(idx) ?? { id: '', name: '', args: '' }
      if (tc.id) cur.id = tc.id
      if (tc.function?.name) cur.name += tc.function.name
      if (tc.function?.arguments) cur.args += tc.function.arguments
      calls.set(idx, cur)
    }
    if (choice.finish_reason) stopReason = choice.finish_reason === 'tool_calls' ? 'tool_use' : choice.finish_reason
  }
  for (const [idx, c] of [...calls.entries()].sort((a, b) => a[0] - b[0])) {
    let input: Record<string, unknown> = {}
    try {
      input = c.args ? JSON.parse(c.args) : {}
    } catch {
      input = { __invalid_json: c.args }
    }
    yield { type: 'tool_use', block: { type: 'tool_use', id: c.id || `call_${idx}_${Date.now()}`, name: c.name, input } }
  }
  yield { type: 'done', stopReason, usage }
}

async function check(res: Response): Promise<void> {
  if (res.ok) return
  let msg = `${res.status} ${res.statusText}`
  try {
    const j = await res.json()
    msg = j.error?.message ?? msg
  } catch {
    // keep status text
  }
  throw new ProviderError(msg, res.status)
}

export function openAIProvider(baseUrl: string, apiKey: string, model: string, fetchImpl: typeof fetch = fetch): Provider {
  const url = baseUrl.replace(/\/+$/, '') + '/chat/completions'
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (apiKey) headers.authorization = `Bearer ${apiKey}`
  return {
    id: `openai:${model}`,
    async *stream(req) {
      const res = await fetchImpl(url, { method: 'POST', headers, body: JSON.stringify(openAIBody(req, model, true)), signal: req.signal })
      await check(res)
      if (!res.body) throw new ProviderError('Empty response from the model provider')
      yield* openAIEvents(parseSSE(res.body, req.signal))
    },
    async complete(system, prompt, maxTokens, signal) {
      const body = openAIBody({ system, messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }], tools: [], maxTokens }, model, false)
      const res = await fetchImpl(url, { method: 'POST', headers, body: JSON.stringify(body), signal })
      await check(res)
      const j = await res.json()
      return j.choices?.[0]?.message?.content ?? ''
    },
  }
}
