import { addToAgentGroup, agentGroupIds, findAgentGroup } from '../background/tabGroup'
import { normalizeUrl, waitForLoad } from '../background/tabs'
import { text } from '../shared/protocol'
import { ToolError } from '../shared/errors'
import { defineTool } from './types'

interface TabInfo {
  tabId: number
  title: string
  url: string
  active: boolean
  windowId: number
}

function info(tab: chrome.tabs.Tab): TabInfo {
  return { tabId: tab.id!, title: tab.title ?? '', url: tab.url ?? tab.pendingUrl ?? '', active: tab.active, windowId: tab.windowId }
}

async function focusedWindowId(): Promise<number | undefined> {
  try {
    return (await chrome.windows.getLastFocused({ windowTypes: ['normal'] })).id
  } catch {
    return undefined
  }
}

async function createAgentTab(url?: string): Promise<chrome.tabs.Tab> {
  const windowId = await focusedWindowId()
  let tab = await chrome.tabs.create({ url: url ? normalizeUrl(url) : 'about:blank', active: true, ...(windowId !== undefined ? { windowId } : {}) })
  await addToAgentGroup(tab)
  if (url) tab = await waitForLoad(tab.id!, 30000)
  return tab
}

export const tabsContext = defineTool<{ createIfEmpty?: boolean }>({
  name: 'tabs_context',
  async execute({ createIfEmpty }) {
    const windowId = await focusedWindowId()
    if (createIfEmpty && windowId !== undefined && (await findAgentGroup(windowId)) === undefined) {
      await createAgentTab()
    }
    const groups = await agentGroupIds()
    const tabs = await chrome.tabs.query({ windowType: 'normal' })
    const agentTabs = tabs.filter((t) => t.id !== undefined && groups.has(t.groupId)).map(info)
    const userTabs = tabs.filter((t) => t.id !== undefined && !groups.has(t.groupId)).map(info)
    const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
    return text(
      JSON.stringify(
        {
          activeTabId: active?.id ?? null,
          agentTabs,
          userTabs,
          note: agentTabs.length === 0 ? 'No OpenChrome working tabs yet. Use tabs_create to open one.' : undefined,
        },
        null,
        1,
      ),
    )
  },
})

export const tabsCreate = defineTool<{ url?: string }>({
  name: 'tabs_create',
  async execute({ url }) {
    if (url && /^javascript:/i.test(url.trim())) throw new ToolError('invalid_args', 'javascript: URLs are not allowed.')
    const tab = await createAgentTab(url)
    return text(JSON.stringify({ created: info(tab) }, null, 1))
  },
})
