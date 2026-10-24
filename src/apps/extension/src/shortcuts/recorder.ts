import { callContent } from '../background/content'
import { isRestrictedUrl } from '../background/tabs'
import { createProvider, getAgentSettings } from '../agent/settings'
import type { RecordedEvent } from '../content/recorder'
import { slugify } from './store'

// Workflow recording: watch the user do a task in one tab, then turn the
// steps into a reusable shortcut prompt.

export type Step = RecordedEvent | { kind: 'navigate'; url: string; at: number }

interface Session {
  tabId: number
  steps: Step[]
  startedAt: number
}

let session: Session | undefined

export function recordingStatus(): { recording: boolean; tabId?: number; steps: number } {
  return { recording: Boolean(session), tabId: session?.tabId, steps: session?.steps.length ?? 0 }
}

async function arm(tabId: number): Promise<void> {
  const tab = await chrome.tabs.get(tabId).catch(() => undefined)
  if (!tab || isRestrictedUrl(tab.url)) return
  await callContent(tabId, { oc: 'record_start' }).catch(() => undefined)
}

function onUpdated(tabId: number, info: chrome.tabs.TabChangeInfo, tab: chrome.tabs.Tab): void {
  if (!session || tabId !== session.tabId) return
  if (info.status === 'complete') {
    const last = [...session.steps].reverse().find((s) => s.kind === 'navigate') as Extract<Step, { kind: 'navigate' }> | undefined
    if (tab.url && tab.url !== last?.url) session.steps.push({ kind: 'navigate', url: tab.url, at: Date.now() })
    void arm(tabId)
  }
}

export async function startWorkflowRecording(tabId: number): Promise<void> {
  if (session) await stopWorkflowRecording()
  const tab = await chrome.tabs.get(tabId)
  session = { tabId, steps: tab.url && !isRestrictedUrl(tab.url) ? [{ kind: 'navigate', url: tab.url, at: Date.now() }] : [], startedAt: Date.now() }
  chrome.tabs.onUpdated.addListener(onUpdated)
  await arm(tabId)
}

export function onWorkflowEvent(tabId: number, event: RecordedEvent): void {
  if (!session || tabId !== session.tabId) return
  const last = session.steps[session.steps.length - 1]
  // Collapse repeated edits of the same field into the final value.
  if (last && last.kind === 'input' && event.kind === 'input' && last.target === event.target) session.steps[session.steps.length - 1] = event
  else session.steps.push(event)
}

export async function stopWorkflowRecording(): Promise<Step[]> {
  const s = session
  session = undefined
  chrome.tabs.onUpdated.removeListener(onUpdated)
  if (!s) return []
  await callContent(s.tabId, { oc: 'record_stop' }).catch(() => undefined)
  return s.steps
}

export function describeSteps(steps: Step[]): string[] {
  return steps.map((s) => {
    switch (s.kind) {
      case 'navigate':
        return `Go to ${s.url}`
      case 'click':
        return `Click ${s.target}`
      case 'input':
        return `Set ${s.target} to "${s.value}"`
      case 'submit':
        return `Submit ${s.target}`
      case 'key':
        return `Press ${s.key} in ${s.target}`
    }
  })
}

export interface WorkflowDraft {
  name: string
  command: string
  prompt: string
  steps: string[]
  generatedBy: 'model' | 'steps'
}

const SYSTEM = `You turn a recording of someone using a website into reusable instructions for an AI agent that controls a web browser. Write clear numbered steps that describe intent ("Open the Reports page", "Set the date range to last month") rather than pixel positions. Where a typed value is likely to change between runs, write it as a {{placeholder}} and list the placeholders at the end under "Inputs:". Keep it short.
Reply in exactly this format:
NAME: <3-6 word name>
<instructions>`

export async function draftWorkflow(steps: Step[]): Promise<WorkflowDraft> {
  const lines = describeSteps(steps)
  const fallback: WorkflowDraft = {
    name: 'Recorded workflow',
    command: 'recorded-workflow',
    prompt: `Repeat this recorded workflow:\n${lines.map((l, i) => `${i + 1}. ${l}`).join('\n')}`,
    steps: lines,
    generatedBy: 'steps',
  }
  if (lines.length === 0) return fallback
  const provider = createProvider(await getAgentSettings())
  if (typeof provider === 'string' || !provider.complete) return fallback
  try {
    const reply = await provider.complete(SYSTEM, `Recorded steps:\n${lines.map((l, i) => `${i + 1}. ${l}`).join('\n')}`, 700)
    const m = /^\s*NAME:\s*(.+)\n([\s\S]+)$/i.exec(reply.trim())
    if (!m) return { ...fallback, prompt: reply.trim() || fallback.prompt, generatedBy: 'model' }
    return { name: m[1].trim(), command: slugify(m[1]), prompt: m[2].trim(), steps: lines, generatedBy: 'model' }
  } catch {
    return fallback
  }
}
