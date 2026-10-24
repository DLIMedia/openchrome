import { callContent } from '../background/content'
import { getScriptableTab } from '../background/tabs'
import type { PageText } from '../content/messages'
import { text } from '../shared/protocol'
import { defineTool } from './types'

export const getPageText = defineTool<{ tabId?: number; max_chars?: number }>({
  name: 'get_page_text',
  async execute({ tabId, max_chars }) {
    const tab = await getScriptableTab(tabId)
    const page = await callContent<PageText>(tab.id, { oc: 'get_page_text', maxChars: max_chars ?? 50000 })
    const header = [`Title: ${page.title}`, `URL: ${page.url}`, `Source element: ${page.source}`]
    if (page.truncated) header.push(`Truncated: showing ${page.text.length} of ${page.totalChars} characters`)
    return text(`${header.join('\n')}\n---\n${page.text}`)
  },
})
