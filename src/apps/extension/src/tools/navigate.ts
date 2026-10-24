import { getTab, normalizeUrl, waitForLoad, isRestrictedUrl } from '../background/tabs'
import { isAttached, setAutoAcceptBeforeUnload, takeHandledDialogs } from '../cdp/debugger'
import { ToolError } from '../shared/errors'
import { text } from '../shared/protocol'
import { defineTool } from './types'
import { recordAction } from './gif'

export const navigate = defineTool<{ url: string; tabId?: number }>({
  name: 'navigate',
  async execute({ url, tabId }) {
    const tab = await getTab(tabId)
    const id = tab.id!
    setAutoAcceptBeforeUnload(id, true)
    try {
      const r = await go(tab, id, url)
      await recordAction(id, `Opened ${url}`)
      const notes = isAttached(id) ? takeHandledDialogs(id) : []
      return notes.length ? text(`${r}\n${notes.map((n) => `Note: ${n}`).join('\n')}`) : text(r)
    } finally {
      setAutoAcceptBeforeUnload(id, false)
    }
  },
})

async function go(tab: chrome.tabs.Tab, id: number, url: string): Promise<string> {
  const target = url.trim()
  if (target === 'back' || target === 'forward') {
    const before = tab.url
    try {
      if (target === 'back') await chrome.tabs.goBack(id)
      else await chrome.tabs.goForward(id)
    } catch (err) {
      throw new ToolError('navigation_failed', `Cannot go ${target}: ${err instanceof Error ? err.message : String(err)}`)
    }
    const after = await waitForLoad(id)
    if (after.url === before) throw new ToolError('navigation_failed', `There is no page to go ${target} to.`)
    return JSON.stringify({ tabId: id, url: after.url, title: after.title }, null, 1)
  }
  if (/^(javascript|data|file):/i.test(target)) {
    throw new ToolError('invalid_args', 'javascript:, data: and file: URLs are not allowed.')
  }
  const dest = normalizeUrl(target)
  try {
    await chrome.tabs.update(id, { url: dest })
  } catch (err) {
    throw new ToolError('navigation_failed', err instanceof Error ? err.message : String(err))
  }
  const done = await waitForLoad(id)
  const loaded = done.status === 'complete'
  const finalUrl = done.url ?? done.pendingUrl
  const notes: string[] = []
  if (!loaded) notes.push('The page is still loading.')
  if (isRestrictedUrl(finalUrl)) notes.push('This is a browser page; only navigate works here.')
  return JSON.stringify({ tabId: id, url: finalUrl, title: done.title, ...(notes.length ? { note: notes.join(' ') } : {}) }, null, 1)
}
