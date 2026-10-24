import { getShortcut, listShortcuts } from '../shortcuts/store'
import { ToolError } from '../shared/errors'
import { text } from '../shared/protocol'
import { defineTool } from './types'

export const shortcutsList = defineTool<Record<string, never>>({
  name: 'shortcuts_list',
  async execute() {
    const all = await listShortcuts()
    if (all.length === 0) return text('The user has no saved shortcuts or workflows.')
    return text(
      JSON.stringify(
        all.map((s) => ({
          id: s.id,
          command: s.command,
          name: s.name,
          isWorkflow: s.isWorkflow,
          summary: s.prompt.length > 160 ? s.prompt.slice(0, 159) + '…' : s.prompt,
          ...(s.schedule?.enabled ? { scheduled: `${s.schedule.frequency} at ${s.schedule.time}` } : {}),
        })),
        null,
        1,
      ),
    )
  },
})

export const shortcutsExecute = defineTool<{ shortcutId?: string; command?: string }>({
  name: 'shortcuts_execute',
  async execute({ shortcutId, command }) {
    const key = shortcutId ?? command
    if (!key) throw new ToolError('invalid_args', 'Pass shortcutId or command. Use shortcuts_list to see them.')
    const sc = await getShortcut(key)
    if (!sc) throw new ToolError('invalid_args', `No shortcut "${key}". Use shortcuts_list to see the saved shortcuts.`)
    return text(
      `Run the user's saved ${sc.isWorkflow ? 'workflow' : 'shortcut'} "${sc.name}" (/${sc.command}) now, in the current tab unless it says otherwise. Its instructions:\n\n${sc.prompt}`,
    )
  },
})
