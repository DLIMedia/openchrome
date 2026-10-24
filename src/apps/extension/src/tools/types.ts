import type { ToolResult } from '../shared/protocol'

export interface ToolContext {
  /** Who asked: an MCP client (via the native host) or the side panel agent. */
  source: 'mcp' | 'sidepanel'
  clientId?: string
  /** Side panel session, when source is "sidepanel". */
  sessionId?: string
  signal?: AbortSignal
  /** Tool-use ID from the model, used for one-time permission grants. */
  toolUseId?: string
  /** Tells the caller the tool is waiting on the user (extends its timeout). */
  notifyWaiting?: (extendMs: number) => void
}

export interface Tool<A = Record<string, unknown>> {
  name: string
  execute(args: A, ctx: ToolContext): Promise<ToolResult>
}

export function defineTool<A>(tool: Tool<A>): Tool<A> {
  return tool
}
