import { callContent } from '../background/content'
import { getScriptableTab } from '../background/tabs'
import { assertNoDialog } from '../cdp/debugger'
import type { ReadPageResult } from '../content/messages'
import { ToolError } from '../shared/errors'
import { text } from '../shared/protocol'
import { defineTool } from './types'

export const readPage = defineTool<{ tabId?: number; filter?: 'all' | 'interactive'; depth?: number; ref_id?: string; max_chars?: number }>({
  name: 'read_page',
  async execute({ tabId, filter = 'all', depth = 15, ref_id, max_chars = 50000 }) {
    const tab = await getScriptableTab(tabId)
    assertNoDialog(tab.id)
    const r = await callContent<ReadPageResult>(tab.id, { oc: 'read_page', filter, depth, maxChars: max_chars, refId: ref_id })
    if (r.overflow) {
      throw new ToolError(
        'invalid_args',
        `The page structure is larger than max_chars (${max_chars}). Try filter "interactive", a smaller depth, ref_id to read one region, or a larger max_chars.`,
      )
    }
    const vp = r.viewport
    const header = [
      `Page: ${r.title}`,
      `URL: ${r.url}`,
      `Viewport: ${vp.width}x${vp.height}, scrolled to y=${vp.scrollY} of ${vp.scrollHeight}`,
      `${r.nodeCount} elements${filter === 'interactive' ? ' (interactive only)' : ''}${ref_id ? ` under ${ref_id}` : ''}`,
    ]
    return text(`${header.join('\n')}\n---\n${r.text || '(no matching elements)'}`)
  },
})
