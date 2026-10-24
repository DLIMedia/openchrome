import { toolSchemas, type ToolSchema } from '../shared/schemas'
import { validate } from '../shared/validate'
import { ToolError, toToolError } from '../shared/errors'
import type { ToolResult } from '../shared/protocol'
import type { Tool, ToolContext } from './types'
import { getPageText } from './pageText'
import { navigate } from './navigate'
import { tabsContext, tabsCreate } from './tabs'
import { readPage } from './readPage'
import { computer } from './computer'
import { formInput } from './formInput'
import { javascriptTool } from './javascript'
import { readConsole, readNetwork } from './diagnostics'
import { fileUpload, find, handleDialogTool, resizeWindow, uploadImage } from './misc'
import { updatePlan } from './plan'
import { gifCreator } from './gif'
import { shortcutsExecute, shortcutsList } from './shortcuts'

// Every tool is registered here. MCP requests and the side panel agent both
// execute tools through executeTool, so behavior is identical in both modes.
const tools: Tool<any>[] = [
  tabsContext,
  tabsCreate,
  navigate,
  getPageText,
  readPage,
  find,
  computer,
  formInput,
  javascriptTool,
  readConsole,
  readNetwork,
  resizeWindow,
  fileUpload,
  uploadImage,
  handleDialogTool,
  updatePlan,
  gifCreator,
  shortcutsList,
  shortcutsExecute,
]

const registry = new Map<string, Tool<any>>(tools.map((t) => [t.name, t]))

export function listTools(): ToolSchema[] {
  return [...registry.keys()].map((name) => toolSchemas[name]).filter((s): s is ToolSchema => Boolean(s))
}

export function getToolSchema(name: string): ToolSchema | undefined {
  return registry.has(name) ? toolSchemas[name] : undefined
}

export type BeforeExecuteHook = (tool: ToolSchema, args: Record<string, unknown>, ctx: ToolContext) => Promise<void>

const beforeHooks: BeforeExecuteHook[] = []

/** Registers a hook (for example the permission check) run before every tool. */
export function onBeforeExecute(hook: BeforeExecuteHook): void {
  beforeHooks.push(hook)
}

export interface ActivityEntry {
  at: number
  tool: string
  source: ToolContext['source']
  clientId?: string
  ms: number
  ok: boolean
  error?: string
}

const activity: ActivityEntry[] = []
export function recentActivity(): ActivityEntry[] {
  return activity.slice()
}

export async function executeTool(name: string, rawArgs: unknown, ctx: ToolContext): Promise<ToolResult> {
  const started = Date.now()
  const entry: ActivityEntry = { at: started, tool: name, source: ctx.source, clientId: ctx.clientId, ms: 0, ok: true }
  try {
    const tool = registry.get(name)
    const schema = toolSchemas[name]
    if (!tool || !schema) throw new ToolError('unknown_tool', `Unknown tool "${name}".`)
    const args = (rawArgs ?? {}) as Record<string, unknown>
    const problems = validate(schema.inputSchema, args)
    if (problems.length > 0) throw new ToolError('invalid_args', problems.join('; '))
    for (const hook of beforeHooks) await hook(schema, args, ctx)
    if (ctx.signal?.aborted) throw new ToolError('cancelled', 'The action was cancelled.')
    return await tool.execute(args, ctx)
  } catch (err) {
    const e = toToolError(err)
    entry.ok = false
    entry.error = `${e.code}: ${e.message}`
    throw e
  } finally {
    entry.ms = Date.now() - started
    activity.push(entry)
    if (activity.length > 200) activity.shift()
  }
}
