import { runAgent, type ToolOutcome } from '../agent/loop'
import type { PromptContext } from '../agent/prompt'
import { createProvider, getAgentSettings } from '../agent/settings'
import { newSession, saveSession } from '../agent/sessions'
import type { Message } from '../agent/types'
import { addToAgentGroup } from '../background/tabGroup'
import { isRestrictedUrl, normalizeUrl, waitForLoad } from '../background/tabs'
import { toolSchemas } from '../shared/schemas'
import { executeTool } from '../tools/registry'
import { getShortcut, listShortcuts, markRun } from './store'

// Runs shortcuts in the background: on a schedule (chrome.alarms) or on demand.
// Permission prompts open approval windows, since no side panel is attached.

const PREFIX = 'shortcut:'
const running = new Set<string>()

export async function syncAlarms(): Promise<void> {
  const all = await listShortcuts()
  const wanted = new Map(all.filter((s) => s.schedule?.enabled && s.schedule.nextRun).map((s) => [PREFIX + s.id, s.schedule!.nextRun!]))
  for (const alarm of await chrome.alarms.getAll()) {
    if (alarm.name.startsWith(PREFIX) && (!wanted.has(alarm.name) || wanted.get(alarm.name) !== alarm.scheduledTime)) await chrome.alarms.clear(alarm.name)
  }
  for (const [name, when] of wanted) {
    const existing = await chrome.alarms.get(name)
    if (!existing) await chrome.alarms.create(name, { when: Math.max(when, Date.now() + 1000) })
  }
}

export interface RunResult {
  ok: boolean
  sessionId?: string
  summary: string
}

function notify(title: string, message: string): void {
  try {
    chrome.notifications.create({ type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon-128.png'), title, message: message.slice(0, 300) })
  } catch {
    // Notifications are optional.
  }
}

export async function runShortcut(id: string, trigger: 'scheduled' | 'manual'): Promise<RunResult> {
  const sc = await getShortcut(id)
  if (!sc) return { ok: false, summary: 'Shortcut not found.' }
  if (running.has(sc.id)) return { ok: false, summary: 'This shortcut is already running.' }
  const settings = await getAgentSettings()
  const provider = createProvider(settings)
  if (typeof provider === 'string') {
    notify(`OpenChrome could not run "${sc.name}"`, provider)
    return { ok: false, summary: provider }
  }
  running.add(sc.id)
  const session = newSession()
  session.title = `${trigger === 'scheduled' ? '⏰ ' : ''}${sc.name}`
  try {
    const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => undefined)
    const start = sc.schedule?.startUrl ? normalizeUrl(sc.schedule.startUrl) : 'about:blank'
    let tab = await chrome.tabs.create({ url: start, active: true, ...(win?.id !== undefined ? { windowId: win.id } : {}) })
    await addToAgentGroup(tab)
    if (start !== 'about:blank') tab = await waitForLoad(tab.id!)
    const tabId = tab.id!

    const messages: Message[] = [{ role: 'user', content: [{ type: 'text', text: sc.prompt }] }]
    const context = async (): Promise<PromptContext> => {
      const cur = await chrome.tabs.get(tabId).catch(() => undefined)
      const tabs = await chrome.tabs.query({ windowType: 'normal' })
      const sum = (t: chrome.tabs.Tab) => ({ tabId: t.id!, title: t.title ?? '', url: t.url ?? '', active: t.active })
      return { platform: navigator.userAgent.includes('Mac') ? 'macOS' : navigator.userAgent.includes('Win') ? 'Windows' : 'Linux', now: new Date(), currentTab: cur ? sum(cur) : undefined, tabs: tabs.filter((t) => t.id !== undefined).map(sum), restricted: isRestrictedUrl(cur?.url) }
    }
    const controller = new AbortController()
    const status = await runAgent({
      provider,
      settings,
      messages,
      tools: Object.values(toolSchemas).map((s) => ({ name: s.name, description: s.description, inputSchema: s.inputSchema })),
      restrictedTools: ['navigate', 'tabs_context', 'tabs_create', 'update_plan'],
      signal: controller.signal,
      context,
      execute: async (call): Promise<ToolOutcome> => {
        const args = { ...call.input }
        if (args.tabId === undefined && toolSchemas[call.name]?.inputSchema.properties?.tabId) args.tabId = tabId
        try {
          const r = await executeTool(call.name, args, { source: 'sidepanel', sessionId: session.id, toolUseId: call.id })
          return { content: r.content.map((c) => (c.type === 'image' ? { type: 'image', mimeType: c.mimeType, data: c.data } : { type: 'text', text: c.text })), isError: Boolean(r.isError) }
        } catch (err) {
          return { content: [{ type: 'text', text: `[${(err as { code?: string }).code ?? 'internal_error'}] ${(err as Error).message}` }], isError: true }
        }
      },
      onUpdate: () => {},
      onStatus: () => {},
    })
    session.messages = messages
    await saveSession(session)
    const last = [...messages].reverse().find((m) => m.role === 'assistant')
    const summary = last?.content.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join(' ').trim() || `Finished (${status}).`
    notify(`OpenChrome ran "${sc.name}"`, summary)
    return { ok: status === 'done', sessionId: session.id, summary }
  } catch (err) {
    notify(`OpenChrome could not run "${sc.name}"`, (err as Error).message)
    return { ok: false, summary: (err as Error).message }
  } finally {
    running.delete(sc.id)
    if (trigger === 'scheduled') {
      await markRun(sc.id, Date.now())
      await syncAlarms()
    }
  }
}

export function initScheduler(): void {
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name.startsWith(PREFIX)) void runShortcut(alarm.name.slice(PREFIX.length), 'scheduled')
  })
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.shortcuts) void syncAlarms()
  })
  void syncAlarms()
}
