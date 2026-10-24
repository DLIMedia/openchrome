import { compactImages } from './compact'
import { buildSystemPrompt, tabReminder, type PromptContext } from './prompt'
import type { AgentSettings, ImageBlock, Message, Provider, TextBlock, ToolDef, ToolResultBlock, ToolUseBlock } from './types'

export type RunStatus = 'thinking' | 'acting' | 'done' | 'stopped' | 'error' | 'max_steps'

export interface ToolOutcome {
  content: (TextBlock | ImageBlock)[]
  isError: boolean
}

export interface RunOptions {
  provider: Provider
  settings: Pick<AgentSettings, 'maxSteps' | 'maxTokens' | 'keepImages'>
  /** Conversation so far, ending with the new user message. Mutated in place. */
  messages: Message[]
  tools: ToolDef[]
  /** Tools offered when the current tab cannot be scripted. */
  restrictedTools: string[]
  execute(call: ToolUseBlock, signal: AbortSignal): Promise<ToolOutcome>
  context(): Promise<PromptContext>
  signal: AbortSignal
  onUpdate(messages: Message[]): void
  onStatus(status: RunStatus, detail?: string): void
}

function tabsKey(ctx: PromptContext): string {
  return ctx.tabs.map((t) => `${t.tabId}|${t.url}`).join('\n')
}

/** Runs the tool-use loop until the model stops calling tools. */
export async function runAgent(o: RunOptions): Promise<RunStatus> {
  const { messages, signal } = o
  let ctx = await o.context()
  for (let step = 0; step < o.settings.maxSteps; step++) {
    if (signal.aborted) return finish(o, 'stopped')
    o.onStatus('thinking')
    const tools = ctx.restricted ? o.tools.filter((t) => o.restrictedTools.includes(t.name)) : o.tools
    const assistant: Message = { role: 'assistant', content: [] }
    messages.push(assistant)
    try {
      const stream = o.provider.stream({
        system: buildSystemPrompt(ctx),
        messages: compactImages(messages.slice(0, -1), o.settings.keepImages).messages,
        tools,
        maxTokens: o.settings.maxTokens,
        signal,
      })
      for await (const ev of stream) {
        if (ev.type === 'text') {
          const last = assistant.content[assistant.content.length - 1]
          if (last?.type === 'text') last.text += ev.text
          else assistant.content.push({ type: 'text', text: ev.text })
          o.onUpdate(messages)
        } else if (ev.type === 'tool_use') {
          assistant.content.push(ev.block)
          o.onUpdate(messages)
        }
      }
    } catch (err) {
      repairTail(messages)
      o.onUpdate(messages)
      if (signal.aborted || (err as Error).name === 'AbortError') return finish(o, 'stopped')
      o.onStatus('error', (err as Error).message)
      return 'error'
    }
    if (assistant.content.length === 0) messages.pop()

    const calls = assistant.content.filter((b): b is ToolUseBlock => b.type === 'tool_use')
    if (calls.length === 0) return finish(o, 'done')

    o.onStatus('acting')
    const before = tabsKey(ctx)
    const results: ToolResultBlock[] = []
    for (const call of calls) {
      if (signal.aborted) {
        results.push({ type: 'tool_result', toolUseId: call.id, content: [{ type: 'text', text: '[cancelled] The user stopped the task.' }], isError: true })
        continue
      }
      const out = await o.execute(call, signal)
      results.push({ type: 'tool_result', toolUseId: call.id, content: out.content, isError: out.isError })
    }
    const user: Message = { role: 'user', content: results }
    ctx = await o.context()
    if (tabsKey(ctx) !== before) user.content.push({ type: 'text', text: tabReminder(ctx.tabs, ctx.currentTab?.tabId) })
    messages.push(user)
    o.onUpdate(messages)
  }
  messages.push({
    role: 'assistant',
    content: [{ type: 'text', text: `I stopped after ${o.settings.maxSteps} steps. Tell me to continue if you want me to keep going.` }],
  })
  o.onUpdate(messages)
  return finish(o, 'max_steps')
}

function finish(o: RunOptions, status: RunStatus): RunStatus {
  if (status === 'stopped') repairTail(o.messages)
  o.onStatus(status)
  return status
}

/** Ensures every tool_use has a tool_result so the conversation stays valid. */
export function repairTail(messages: Message[]): void {
  const last = messages[messages.length - 1]
  if (!last || last.role !== 'assistant') return
  if (last.content.length === 0) {
    messages.pop()
    return
  }
  const calls = last.content.filter((b): b is ToolUseBlock => b.type === 'tool_use')
  if (calls.length) {
    messages.push({
      role: 'user',
      content: calls.map((c) => ({ type: 'tool_result', toolUseId: c.id, content: [{ type: 'text', text: '[cancelled] The task was interrupted.' }], isError: true })),
    })
  }
}
