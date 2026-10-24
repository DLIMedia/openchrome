import { executeTool } from '../tools/registry'
import { addPresenter, cancelPrompts } from '../permissions/prompts'
import { clearPlan } from '../permissions/manager'
import type { PromptRequest } from '../permissions/types'
import type { ToolResult } from '../shared/protocol'

// Bridges side panel pages to the tool registry. Each panel connects a port
// named "sidepanel"; tool calls run here, where the debugger and permission
// manager live, and permission prompts for the panel's session are shown inline.

export type PanelToHost =
  | { type: 'session'; sessionId: string }
  | { type: 'tool'; callId: string; name: string; args: Record<string, unknown>; sessionId: string; toolUseId: string }
  | { type: 'cancel'; sessionId: string }

export type HostToPanel =
  | { type: 'tool_result'; callId: string; result?: ToolResult; error?: { code: string; message: string } }
  | { type: 'prompt'; req: PromptRequest }

interface Panel {
  port: chrome.runtime.Port
  sessionId?: string
  controllers: Map<string, AbortController>
}

const panels = new Set<Panel>()

function panelFor(source: string): Panel | undefined {
  for (const p of panels) if (p.sessionId && source === `sidepanel:${p.sessionId}`) return p
  return undefined
}

export function initSidepanelHost(): void {
  addPresenter((req) => {
    const panel = panelFor(req.source)
    if (!panel) return false
    panel.port.postMessage({ type: 'prompt', req } satisfies HostToPanel)
    return true
  })

  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== 'sidepanel' || port.sender?.id !== chrome.runtime.id) return
    const panel: Panel = { port, controllers: new Map() }
    panels.add(panel)

    port.onMessage.addListener((msg: PanelToHost) => {
      switch (msg.type) {
        case 'session':
          panel.sessionId = msg.sessionId
          break
        case 'tool': {
          const controller = new AbortController()
          panel.controllers.set(msg.callId, controller)
          void executeTool(msg.name, msg.args, { source: 'sidepanel', sessionId: msg.sessionId, toolUseId: msg.toolUseId, signal: controller.signal })
            .then(
              (result) => port.postMessage({ type: 'tool_result', callId: msg.callId, result } satisfies HostToPanel),
              (err) =>
                port.postMessage({
                  type: 'tool_result',
                  callId: msg.callId,
                  error: { code: (err as { code?: string }).code ?? 'internal_error', message: (err as Error).message },
                } satisfies HostToPanel),
            )
            .finally(() => panel.controllers.delete(msg.callId))
          break
        }
        case 'cancel':
          for (const c of panel.controllers.values()) c.abort()
          cancelPrompts(`sidepanel:${msg.sessionId}`)
          break
      }
    })

    port.onDisconnect.addListener(() => {
      panels.delete(panel)
      for (const c of panel.controllers.values()) c.abort()
      if (panel.sessionId) {
        cancelPrompts(`sidepanel:${panel.sessionId}`)
        clearPlan(`session:${panel.sessionId}`)
      }
    })
  })
}
