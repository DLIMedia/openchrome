// Tool definitions come from the repo-level schemas/tools/*.json files, the
// same files the Go MCP server embeds.
export interface JsonSchema {
  type?: string | string[]
  description?: string
  properties?: Record<string, JsonSchema>
  required?: string[]
  enum?: unknown[]
  items?: JsonSchema
  minimum?: number
  maximum?: number
  minItems?: number
  maxItems?: number
  additionalProperties?: boolean
}

export type PermissionKind = 'none' | 'read' | 'navigate' | 'click' | 'type' | 'upload' | 'plan' | 'execute'

export interface ToolSchema {
  name: string
  title?: string
  description: string
  inputSchema: JsonSchema
  annotations?: Record<string, unknown>
  timeoutMs?: number
  permission: PermissionKind
}

const modules = import.meta.glob<ToolSchema>('../../../../schemas/tools/*.json', { eager: true, import: 'default' })

export const toolSchemas: Record<string, ToolSchema> = Object.fromEntries(
  Object.values(modules).map((schema) => [schema.name, schema]),
)
