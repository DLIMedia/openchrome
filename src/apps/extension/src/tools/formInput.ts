import { callContent } from '../background/content'
import { getScriptableTab } from '../background/tabs'
import { assertNoDialog } from '../cdp/debugger'
import { text } from '../shared/protocol'
import { defineTool } from './types'

export const formInput = defineTool<{ ref: string; value: unknown; tabId?: number }>({
  name: 'form_input',
  async execute({ ref, value, tabId }) {
    const tab = await getScriptableTab(tabId)
    assertNoDialog(tab.id)
    const summary = await callContent<string>(tab.id, { oc: 'form_input', ref, value })
    return text(`${summary}.`)
  },
})
