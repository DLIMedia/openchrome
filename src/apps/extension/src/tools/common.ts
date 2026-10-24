import { assertNoDialog, attach, takeHandledDialogs } from '../cdp/debugger'
import { getScriptableTab } from '../background/tabs'
import type { Content, ToolResult } from '../shared/protocol'

export type ScriptableTab = chrome.tabs.Tab & { id: number }

/** Resolves a tab for CDP work: scriptable, not blocked by a dialog, debugger attached. */
export async function prepareTab(tabId: number | undefined, opts: { activate?: boolean } = {}): Promise<ScriptableTab> {
  const tab = await getScriptableTab(tabId)
  await attach(tab.id)
  assertNoDialog(tab.id)
  if (opts.activate && !tab.active) {
    // Background tabs are not painted, so screenshots and input need the tab in front.
    await chrome.tabs.update(tab.id, { active: true })
  }
  return tab
}

/** Builds a result, appending notes about dialogs handled during the action. */
export function result(tabId: number, text: string, extra: Content[] = []): ToolResult {
  const notes = takeHandledDialogs(tabId)
  const body = notes.length ? `${text}\n${notes.map((n) => `Note: ${n}`).join('\n')}` : text
  return { content: [{ type: 'text', text: body }, ...extra] }
}

export function round(n: number): number {
  return Math.round(n)
}
