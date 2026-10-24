// Provider-neutral conversation model (close to the Anthropic Messages shape).

export interface TextBlock {
  type: 'text'
  text: string
}

export interface ImageBlock {
  type: 'image'
  mimeType: string
  data: string
}

export interface ToolUseBlock {
  type: 'tool_use'
  id: string
  name: string
  input: Record<string, unknown>
}

export interface ToolResultBlock {
  type: 'tool_result'
  toolUseId: string
  content: (TextBlock | ImageBlock)[]
  isError?: boolean
}

export type Block = TextBlock | ImageBlock | ToolUseBlock | ToolResultBlock

export interface Message {
  role: 'user' | 'assistant'
  content: Block[]
}

export interface ToolDef {
  name: string
  description: string
  inputSchema: object
}

export interface ModelRequest {
  system: string
  messages: Message[]
  tools: ToolDef[]
  maxTokens: number
  signal?: AbortSignal
}

export type StreamEvent =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; block: ToolUseBlock }
  | { type: 'done'; stopReason: string; usage?: { inputTokens?: number; outputTokens?: number } }

export interface Provider {
  id: string
  stream(req: ModelRequest): AsyncIterable<StreamEvent>
  /** One-shot completion without tools (used by find and summaries). */
  complete?(system: string, prompt: string, maxTokens: number, signal?: AbortSignal): Promise<string>
}

export class ProviderError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message)
  }
}

export type ProviderKind = 'anthropic' | 'openai' | 'mock'

export interface AgentSettings {
  provider: ProviderKind | ''
  anthropicKey: string
  anthropicModel: string
  openaiBaseUrl: string
  openaiKey: string
  openaiModel: string
  maxSteps: number
  maxTokens: number
  /** Screenshots older than this many tool results are replaced with a placeholder. */
  keepImages: number
}

export const DEFAULT_AGENT_SETTINGS: AgentSettings = {
  provider: '',
  anthropicKey: '',
  anthropicModel: 'claude-sonnet-4-5',
  openaiBaseUrl: 'https://api.openai.com/v1',
  openaiKey: '',
  openaiModel: 'gpt-4.1',
  maxSteps: 40,
  maxTokens: 4096,
  keepImages: 3,
}
