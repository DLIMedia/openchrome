import type { HostToPanel, PanelToHost } from '../background/sidepanelHost'
import type { ToolOutcome } from '../agent/loop'
import type { PromptRequest } from '../permissions/types'

/** Port connection from the side panel to the service worker. */
export class HostClient {
  private port!: chrome.runtime.Port
  private pending = new Map<string, (o: ToolOutcome) => void>()
  private seq = 0
  private sessionId?: string
  onPrompt: (req: PromptRequest) => void = () => {}

  constructor() {
    this.connect()
  }

  private connect(): void {
    this.port = chrome.runtime.connect({ name: 'sidepanel' })
    this.port.onMessage.addListener((msg: HostToPanel) => {
      if (msg.type === 'prompt') this.onPrompt(msg.req)
      else if (msg.type === 'tool_result') {
        const done = this.pending.get(msg.callId)
        this.pending.delete(msg.callId)
        if (!done) return
        if (msg.error) done({ content: [{ type: 'text', text: `[${msg.error.code}] ${msg.error.message}` }], isError: true })
        else
          done({
            content: (msg.result?.content ?? []).map((c) => (c.type === 'image' ? { type: 'image', mimeType: c.mimeType, data: c.data } : { type: 'text', text: c.text })),
            isError: Boolean(msg.result?.isError),
          })
      }
    })
    this.port.onDisconnect.addListener(() => {
      // The service worker restarted; fail in-flight calls and reconnect.
      for (const done of this.pending.values()) done({ content: [{ type: 'text', text: '[internal_error] OpenChrome restarted during this action. Try again.' }], isError: true })
      this.pending.clear()
      setTimeout(() => {
        this.connect()
        if (this.sessionId) this.post({ type: 'session', sessionId: this.sessionId })
      }, 200)
    })
  }

  private post(msg: PanelToHost): void {
    try {
      this.port.postMessage(msg)
    } catch {
      // Reconnecting; the caller's promise resolves on disconnect handling.
    }
  }

  setSession(sessionId: string): void {
    this.sessionId = sessionId
    this.post({ type: 'session', sessionId })
  }

  callTool(name: string, args: Record<string, unknown>, sessionId: string, toolUseId: string): Promise<ToolOutcome> {
    const callId = `c${++this.seq}`
    return new Promise((resolve) => {
      this.pending.set(callId, resolve)
      this.post({ type: 'tool', callId, name, args, sessionId, toolUseId })
    })
  }

  cancel(sessionId: string): void {
    this.post({ type: 'cancel', sessionId })
  }
}
