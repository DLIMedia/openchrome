// Mirrors schemas/protocol/message.schema.json and internal/protocol (Go).
export interface TextContent {
  type: 'text'
  text: string
}

export interface ImageContent {
  type: 'image'
  data: string
  mimeType: string
}

export type Content = TextContent | ImageContent

export interface ToolResult {
  content: Content[]
  isError?: boolean
}

export interface BridgeMessage {
  type:
    | 'hello'
    | 'welcome'
    | 'ping'
    | 'pong'
    | 'status'
    | 'tool_request'
    | 'tool_response'
    | 'tool_progress'
    | 'client_connected'
    | 'client_disconnected'
    | 'log'
  id?: string
  tool?: string
  args?: Record<string, unknown>
  client_id?: string
  client_name?: string
  version?: string
  host_pid?: number
  result?: ToolResult
  error?: { code: string; message: string }
  extension?: { connected?: boolean; id?: string; version?: string; browser?: string }
  extend_ms?: number
  level?: 'debug' | 'info' | 'warn' | 'error'
  text?: string
}

export const HOST_NAME = 'ai.openchrome.host'

export function text(t: string): ToolResult {
  return { content: [{ type: 'text', text: t }] }
}
