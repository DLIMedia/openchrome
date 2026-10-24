import { getConnectionState, initNativePort, reconnect } from './nativePort'
import { onBeforeExecute, recentActivity } from '../tools/registry'
import { initDebugger } from '../cdp/debugger'
import { checkPermission } from '../permissions/manager'
import { answerPrompt, getPrompt, initPrompts, listPrompts } from '../permissions/prompts'
import { clearAudit, getAudit, getGrants, getSettings, revokeGrants, updateSettings } from '../permissions/store'
import type { Decision, PermissionType, Settings } from '../permissions/types'
import { initSidepanelHost } from './sidepanelHost'
import { attachedTabs, detachAll } from '../cdp/debugger'
import { deleteShortcut, listShortcuts, saveShortcut, type Shortcut } from '../shortcuts/store'
import { draftWorkflow, onWorkflowEvent, recordingStatus, startWorkflowRecording, stopWorkflowRecording } from '../shortcuts/recorder'
import { initScheduler, runShortcut } from '../shortcuts/scheduler'
import type { RecordedEvent } from '../content/recorder'

export type RuntimeRequest =
  | { type: 'get_status' }
  | { type: 'reconnect' }
  | { type: 'get_activity' }
  | { type: 'get_prompt'; id: string }
  | { type: 'list_prompts' }
  | { type: 'answer_prompt'; id: string; decision: Decision }
  | { type: 'get_settings' }
  | { type: 'update_settings'; patch: Partial<Settings> }
  | { type: 'get_grants' }
  | { type: 'revoke_grants'; domain?: string; permission?: PermissionType | '*' }
  | { type: 'get_audit' }
  | { type: 'clear_audit' }
  | { type: 'list_shortcuts' }
  | { type: 'save_shortcut'; shortcut: Omit<Shortcut, 'id' | 'createdAt' | 'updatedAt'> & { id?: string } }
  | { type: 'delete_shortcut'; id: string }
  | { type: 'run_shortcut'; id: string }
  | { type: 'workflow_start'; tabId: number }
  | { type: 'workflow_stop' }
  | { type: 'workflow_status' }
  | { type: 'get_diagnostics' }
  | { type: 'detach_all' }

async function handle(msg: RuntimeRequest): Promise<unknown> {
  switch (msg.type) {
    case 'get_status':
      return getConnectionState()
    case 'reconnect':
      reconnect()
      return { ok: true }
    case 'get_activity':
      return recentActivity()
    case 'get_prompt':
      return getPrompt(msg.id) ?? null
    case 'list_prompts':
      return listPrompts()
    case 'answer_prompt':
      return { ok: answerPrompt(msg.id, msg.decision) }
    case 'get_settings':
      return getSettings()
    case 'update_settings':
      return updateSettings(msg.patch)
    case 'get_grants':
      return getGrants()
    case 'revoke_grants':
      return { removed: await revokeGrants({ domain: msg.domain, type: msg.permission }) }
    case 'get_audit':
      return getAudit()
    case 'clear_audit':
      await clearAudit()
      return { ok: true }
    case 'list_shortcuts':
      return listShortcuts()
    case 'save_shortcut':
      try {
        return { shortcut: await saveShortcut(msg.shortcut) }
      } catch (err) {
        return { error: (err as Error).message }
      }
    case 'delete_shortcut':
      await deleteShortcut(msg.id)
      return { ok: true }
    case 'run_shortcut':
      return runShortcut(msg.id, 'manual')
    case 'workflow_start':
      await startWorkflowRecording(msg.tabId)
      return recordingStatus()
    case 'workflow_stop':
      return draftWorkflow(await stopWorkflowRecording())
    case 'workflow_status':
      return recordingStatus()
    case 'get_diagnostics':
      return diagnostics()
    case 'detach_all':
      await detachAll()
      return { ok: true }
  }
}

async function diagnostics() {
  const activity = recentActivity()
  const byTool: Record<string, { calls: number; errors: number; totalMs: number }> = {}
  for (const a of activity) {
    const t = (byTool[a.tool] ??= { calls: 0, errors: 0, totalMs: 0 })
    t.calls++
    t.totalMs += a.ms
    if (!a.ok) t.errors++
  }
  const tabs = await Promise.all(attachedTabs().map((id) => chrome.tabs.get(id).then((t) => ({ tabId: id, url: t.url ?? '' }), () => ({ tabId: id, url: '(closed)' }))))
  return {
    extensionVersion: chrome.runtime.getManifest().version,
    extensionId: chrome.runtime.id,
    userAgent: navigator.userAgent,
    connection: await getConnectionState(),
    settings: await getSettings(),
    attachedTabs: tabs,
    pendingPrompts: listPrompts().length,
    recording: recordingStatus(),
    alarms: (await chrome.alarms.getAll()).map((a) => ({ name: a.name, scheduledTime: a.scheduledTime })),
    tools: Object.fromEntries(Object.entries(byTool).map(([k, v]) => [k, { calls: v.calls, errors: v.errors, avgMs: Math.round(v.totalMs / v.calls) }])),
    recentErrors: activity.filter((a) => !a.ok).slice(-20),
  }
}

chrome.runtime.onMessage.addListener((msg: RuntimeRequest | { type: 'workflow_event'; event: RecordedEvent }, sender, sendResponse) => {
  // Events from the workflow recorder content script.
  if (msg && (msg as { type?: string }).type === 'workflow_event' && sender.tab?.id !== undefined && sender.id === chrome.runtime.id) {
    onWorkflowEvent(sender.tab.id, (msg as { event: RecordedEvent }).event)
    return false
  }
  // Only extension pages (not content scripts in web pages) may use these.
  const fromExtensionPage = sender.id === chrome.runtime.id && (sender.url ?? '').startsWith(chrome.runtime.getURL(''))
  if (!fromExtensionPage || !msg || typeof msg !== 'object' || !('type' in msg)) return false
  void handle(msg as RuntimeRequest).then(sendResponse, (err) => sendResponse({ error: String(err) }))
  return true
})

onBeforeExecute(checkPermission)
// Clicking the toolbar button opens the side panel.
void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => undefined)
initDebugger()
initSidepanelHost()
initScheduler()
initPrompts()
initNativePort()
