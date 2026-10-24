import { ToolError } from '../shared/errors'

const RESTRICTED_SCHEMES = ['chrome:', 'chrome-extension:', 'chrome-untrusted:', 'devtools:', 'edge:', 'brave:', 'about:', 'view-source:', 'chrome-search:']
const RESTRICTED_HOSTS = ['chromewebstore.google.com']

/** True when extensions cannot script the page (Chrome blocks injection). */
export function isRestrictedUrl(url: string | undefined): boolean {
  if (!url) return true
  try {
    const u = new URL(url)
    if (RESTRICTED_SCHEMES.includes(u.protocol)) return true
    if (RESTRICTED_HOSTS.includes(u.hostname)) return true
    if (u.hostname === 'chrome.google.com' && u.pathname.startsWith('/webstore')) return true
    return false
  } catch {
    return true
  }
}

export async function getTab(tabId?: number): Promise<chrome.tabs.Tab> {
  if (tabId === undefined) {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
    if (!tab?.id) throw new ToolError('tab_not_found', 'There is no active tab. Call tabs_context to list tabs.')
    return tab
  }
  try {
    return await chrome.tabs.get(tabId)
  } catch {
    throw new ToolError('tab_not_found', `No tab with id ${tabId}. Call tabs_context to list current tabs.`)
  }
}

/** Resolves a tab that can be scripted, or throws restricted_page. */
export async function getScriptableTab(tabId?: number): Promise<chrome.tabs.Tab & { id: number }> {
  const tab = await getTab(tabId)
  if (isRestrictedUrl(tab.url ?? tab.pendingUrl)) {
    throw new ToolError(
      'restricted_page',
      `Tab ${tab.id} shows ${tab.url || 'a browser page'}, which extensions cannot read or control. Use navigate to go to a normal web page.`,
    )
  }
  return tab as chrome.tabs.Tab & { id: number }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Waits until the tab reports status "complete". */
export async function waitForLoad(tabId: number, timeoutMs = 30000): Promise<chrome.tabs.Tab> {
  const deadline = Date.now() + timeoutMs
  await sleep(150)
  for (;;) {
    let tab: chrome.tabs.Tab
    try {
      tab = await chrome.tabs.get(tabId)
    } catch {
      throw new ToolError('tab_not_found', `Tab ${tabId} was closed while loading.`)
    }
    if (tab.status === 'complete') return tab
    if (Date.now() > deadline) return tab
    await sleep(100)
  }
}

export function normalizeUrl(input: string): string {
  const trimmed = input.trim()
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?([/?#]|$)/i.test(trimmed)) return 'http://' + trimmed
  // "host:8080/path" is a host and port, not a scheme.
  if (/^[a-z0-9.-]+:\d+([/?#]|$)/i.test(trimmed)) return 'https://' + trimmed
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return trimmed
  return 'https://' + trimmed
}

export function hostnameOf(url: string | undefined): string {
  try {
    return url ? new URL(url).hostname : ''
  } catch {
    return ''
  }
}
