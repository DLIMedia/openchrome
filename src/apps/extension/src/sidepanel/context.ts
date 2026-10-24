import { isRestrictedUrl } from '../background/tabs'
import type { PromptContext, TabSummary } from '../agent/prompt'

const params = new URLSearchParams(location.search)
/** Tests open the panel in a tab and pass ?tabId=N to pick the page it works on. */
const overrideTabId = params.get('tabId') ? Number(params.get('tabId')) : undefined

function summary(t: chrome.tabs.Tab): TabSummary {
  return { tabId: t.id!, title: t.title ?? '', url: t.url ?? t.pendingUrl ?? '', active: t.active }
}

const ownOrigin = chrome.runtime.getURL('')

/** The tab the assistant works on: the active tab next to the panel. */
export async function currentTab(): Promise<chrome.tabs.Tab | undefined> {
  if (overrideTabId !== undefined) return chrome.tabs.get(overrideTabId).catch(() => undefined)
  const win = await chrome.windows.getCurrent()
  const tabs = await chrome.tabs.query({ windowId: win.id })
  const active = tabs.find((t) => t.active)
  if (active && !(active.url ?? '').startsWith(ownOrigin)) return active
  // Opened as a tab rather than a side panel: use the most recent other tab.
  return tabs.filter((t) => !(t.url ?? '').startsWith(ownOrigin)).sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0]
}

export async function promptContext(): Promise<PromptContext> {
  const cur = await currentTab()
  const tabs = (await chrome.tabs.query({ windowType: 'normal' })).filter((t) => t.id !== undefined && !(t.url ?? '').startsWith(ownOrigin))
  const ua = navigator.userAgent
  const platform = /Mac/i.test(ua) ? 'macOS' : /Win/i.test(ua) ? 'Windows' : /CrOS/i.test(ua) ? 'ChromeOS' : 'Linux'
  return {
    platform,
    now: new Date(),
    currentTab: cur?.id !== undefined ? summary(cur) : undefined,
    tabs: tabs.map(summary),
    restricted: isRestrictedUrl(cur?.url),
  }
}
