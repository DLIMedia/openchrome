import { parseSSE } from '../sse'
import { ProviderError, type Block, type Message, type ModelRequest, type Provider, type StreamEvent, type ToolUseBlock } from '../types'

const API = 'https://api.anthropic.com/v1/messages'

function toAnthropicBlock(b: Block): unknown {
  switch (b.type) {
    case 'text':
      return { type: 'text', text: b.text }
    case 'image':
      return { type: 'image', source: { type: 'base64', media_type: b.mimeType, data: b.data } }
    case 'tool_use':
      return { type: 'tool_use', id: b.id, name: b.name, input: b.input }
    case 'tool_result':
      return {
        type: 'tool_result',
        tool_use_id: b.toolUseId,
        is_error: b.isError || undefined,
        content: b.content.map((c) => toAnthropicBlock(c)),
      }
  }
}

export function toAnthropicMessages(messages: Message[]): unknown[] {
  return messages.map((m) => ({ role: m.role, content: m.content.map(toAnthropicBlock) }))
}

export function anthropicBody(req: ModelRequest, model: string, stream: boolean): Record<string, unknown> {
  const tools = req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema }))
  if (tools.length) (tools[tools.length - 1] as Record<string, unknown>).cache_control = { type: 'ephemeral' }
  return {
    model,
    max_tokens: req.maxTokens,
    stream,
    system: [{ type: 'text', text: req.system, cache_control: { type: 'ephemeral' } }],
    messages: toAnthropicMessages(req.messages),
    ...(tools.length ? { tools } : {}),
  }
}

/** Converts Anthropic SSE records into stream events. */
export async function* anthropicEvents(records: AsyncIterable<{ event: string; data: string }>): AsyncIterable<StreamEvent> {
  const tools = new Map<number, { id: string; name: string; json: string }>()
  let stopReason = 'end_turn'
  let usage: { inputTokens?: number; outputTokens?: number } = {}
  for await (const rec of records) {
    let d: any
    try {
      d = JSON.parse(rec.data)
    } catch {
      continue
    }
    switch (d.type) {
      case 'message_start':
        usage.inputTokens = d.message?.usage?.input_tokens
        break
      case 'content_block_start':
        if (d.content_block?.type === 'tool_use') tools.set(d.index, { id: d.content_block.id, name: d.content_block.name, json: '' })
        break
      case 'content_block_delta':
        if (d.delta?.type === 'text_delta') yield { type: 'text', text: d.delta.text }
        else if (d.delta?.type === 'input_json_delta') {
          const t = tools.get(d.index)
          if (t) t.json += d.delta.partial_json
        }
        break
      case 'content_block_stop': {
        const t = tools.get(d.index)
        if (t) {
          tools.delete(d.index)
          let input: Record<string, unknown> = {}
          try {
            input = t.json ? JSON.parse(t.json) : {}
          } catch {
            input = { __invalid_json: t.json }
          }
          const block: ToolUseBlock = { type: 'tool_use', id: t.id, name: t.name, input }
          yield { type: 'tool_use', block }
        }
        break
      }
      case 'message_delta':
        if (d.delta?.stop_reason) stopReason = d.delta.stop_reason
        if (d.usage?.output_tokens !== undefined) usage = { ...usage, outputTokens: d.usage.output_tokens }
        break
      case 'error':
        throw new ProviderError(d.error?.message ?? 'Anthropic API error')
    }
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
  if (res.status === 401) msg = `Invalid Anthropic API key (${msg})`
  throw new ProviderError(msg, res.status)
}

export function anthropicProvider(apiKey: string, model: string, fetchImpl: typeof fetch = fetch): Provider {
  const headers = {
    'content-type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version': '2023-06-01',
    'anthropic-dangerous-direct-browser-access': 'true',
  }
  return {
    id: `anthropic:${model}`,
    async *stream(req) {
      const res = await fetchImpl(API, { method: 'POST', headers, body: JSON.stringify(anthropicBody(req, model, true)), signal: req.signal })
      await check(res)
      if (!res.body) throw new ProviderError('Empty response from Anthropic')
      yield* anthropicEvents(parseSSE(res.body, req.signal))
    },
    async complete(system, prompt, maxTokens, signal) {
      const body = anthropicBody({ system, messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }], tools: [], maxTokens }, model, false)
      const res = await fetchImpl(API, { method: 'POST', headers, body: JSON.stringify(body), signal })
      await check(res)
      const j = await res.json()
      return (j.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('')
    },
  }
}
