import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import readline from 'node:readline'

export interface ToolCallResult {
  isError: boolean
  text: string
  images: { data: string; mimeType: string }[]
  raw: unknown
}

/** Minimal MCP stdio client that drives the real `openchrome mcp` binary. */
export class McpClient {
  private proc: ChildProcessWithoutNullStreams
  private nextId = 1
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>()
  stderr = ''

  constructor(bin: string, env: NodeJS.ProcessEnv) {
    this.proc = spawn(bin, ['mcp'], { env, stdio: ['pipe', 'pipe', 'pipe'] })
    this.proc.stderr.on('data', (d) => (this.stderr += d.toString()))
    const rl = readline.createInterface({ input: this.proc.stdout, crlfDelay: Infinity })
    rl.on('line', (line) => {
      if (!line.trim()) return
      const msg = JSON.parse(line)
      const p = this.pending.get(msg.id)
      if (!p) return
      this.pending.delete(msg.id)
      if (msg.error) p.reject(new Error(`${msg.error.code}: ${msg.error.message}`))
      else p.resolve(msg.result)
    })
    this.proc.on('exit', () => {
      for (const p of this.pending.values()) p.reject(new Error('openchrome mcp exited: ' + this.stderr))
      this.pending.clear()
    })
  }

  request<T = any>(method: string, params?: unknown): Promise<T> {
    const id = this.nextId++
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    })
  }

  async initialize(): Promise<any> {
    const result = await this.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } })
    this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
    return result
  }

  async listTools(): Promise<{ name: string; inputSchema: any }[]> {
    return (await this.request('tools/list')).tools
  }

  async call(name: string, args: Record<string, unknown> = {}): Promise<ToolCallResult> {
    const raw: any = await this.request('tools/call', { name, arguments: args })
    const content: any[] = raw.content ?? []
    return {
      isError: Boolean(raw.isError),
      text: content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'),
      images: content.filter((c) => c.type === 'image').map((c) => ({ data: c.data, mimeType: c.mimeType })),
      raw,
    }
  }

  /** Calls a tool and throws if it returned an error result. */
  async ok(name: string, args: Record<string, unknown> = {}): Promise<ToolCallResult> {
    const r = await this.call(name, args)
    if (r.isError) throw new Error(`${name} failed: ${r.text}`)
    return r
  }

  /** Calls a tool whose text result is JSON. */
  async json<T = any>(name: string, args: Record<string, unknown> = {}): Promise<T> {
    return JSON.parse((await this.ok(name, args)).text) as T
  }

  close(): void {
    this.proc.stdin.end()
    this.proc.kill()
  }
}
