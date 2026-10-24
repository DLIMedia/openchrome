import { useCallback, useEffect, useRef, useState } from 'react'
import { runAgent, type RunStatus } from '../agent/loop'
import { createProvider, getAgentSettings } from '../agent/settings'
import { listSessions, loadSession, newSession, saveSession, titleFrom, type Session, type SessionMeta } from '../agent/sessions'
import type { Message, ToolDef } from '../agent/types'
import { toolSchemas } from '../shared/schemas'
import type { PromptRequest } from '../permissions/types'
import { HostClient } from './host'
import { currentTab, promptContext } from './context'
import { expandCommand } from '../shortcuts/store'

const RESTRICTED_TOOLS = ['navigate', 'tabs_context', 'tabs_create', 'update_plan']

function toolDefs(): ToolDef[] {
  return Object.values(toolSchemas)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => ({ name: s.name, description: s.description, inputSchema: s.inputSchema }))
}

export interface AgentState {
  session: Session
  sessions: SessionMeta[]
  status: RunStatus | 'idle'
  error?: string
  prompts: PromptRequest[]
  running: boolean
  setupMessage?: string
  send(text: string): Promise<void>
  stop(): void
  newChat(): void
  openSession(id: string): Promise<void>
  dismissPrompt(id: string): void
}

export function useAgent(): AgentState {
  const hostRef = useRef<HostClient>()
  if (!hostRef.current) hostRef.current = new HostClient()
  const host = hostRef.current
  const [session, setSession] = useState<Session>(() => newSession())
  const [sessions, setSessions] = useState<SessionMeta[]>([])
  const [status, setStatus] = useState<RunStatus | 'idle'>('idle')
  const [error, setError] = useState<string>()
  const [prompts, setPrompts] = useState<PromptRequest[]>([])
  const [setupMessage, setSetupMessage] = useState<string>()
  const abortRef = useRef<AbortController>()
  const sessionRef = useRef(session)
  sessionRef.current = session

  useEffect(() => {
    host.onPrompt = (req) => setPrompts((p) => [...p.filter((x) => x.id !== req.id), req])
    void listSessions().then(setSessions)
    const checkSetup = async () => {
      const p = createProvider(await getAgentSettings())
      setSetupMessage(typeof p === 'string' ? p : undefined)
    }
    void checkSetup()
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && changes.agentSettings) void checkSetup()
    }
    chrome.storage.onChanged.addListener(onChange)
    return () => chrome.storage.onChanged.removeListener(onChange)
  }, [host])

  useEffect(() => {
    host.setSession(session.id)
  }, [host, session.id])

  const send = useCallback(
    async (text: string) => {
      if (abortRef.current) return
      const settings = await getAgentSettings()
      const provider = createProvider(settings)
      if (typeof provider === 'string') {
        setSetupMessage(provider)
        return
      }
      setError(undefined)
      const s = sessionRef.current
      const expanded = (await expandCommand(text)).text
      const messages: Message[] = [...s.messages, { role: 'user', content: [{ type: 'text', text: expanded }] }]
      const title = s.messages.length === 0 ? titleFrom(text) : s.title
      const update = (msgs: Message[]) => setSession((cur) => (cur.id === s.id ? { ...cur, title, messages: [...msgs] } : cur))
      update(messages)
      const controller = new AbortController()
      abortRef.current = controller
      const tab = await currentTab()
      try {
        await runAgent({
          provider,
          settings,
          messages,
          tools: toolDefs(),
          restrictedTools: RESTRICTED_TOOLS,
          signal: controller.signal,
          context: promptContext,
          execute: async (call) => {
            const args = { ...call.input }
            // Default to the panel's tab when the model omits tabId.
            if (args.tabId === undefined && tab?.id !== undefined && toolSchemas[call.name]?.inputSchema.properties?.tabId) {
              const cur = await currentTab()
              if (cur?.id !== undefined) args.tabId = cur.id
            }
            return host.callTool(call.name, args, s.id, call.id)
          },
          onUpdate: update,
          onStatus: (st, detail) => {
            setStatus(st)
            if (st === 'error') setError(detail)
          },
        })
      } finally {
        abortRef.current = undefined
        setPrompts((p) => p.filter((x) => x.source !== `sidepanel:${s.id}`))
        await saveSession({ ...s, title, messages })
        setSessions(await listSessions())
      }
    },
    [host],
  )

  const stop = useCallback(() => {
    abortRef.current?.abort()
    host.cancel(sessionRef.current.id)
  }, [host])

  const newChat = useCallback(() => {
    if (abortRef.current) return
    setSession(newSession())
    setStatus('idle')
    setError(undefined)
  }, [])

  const openSession = useCallback(async (id: string) => {
    if (abortRef.current) return
    const s = await loadSession(id)
    if (s) {
      setSession(s)
      setStatus('idle')
      setError(undefined)
    }
  }, [])

  const dismissPrompt = useCallback((id: string) => setPrompts((p) => p.filter((x) => x.id !== id)), [])

  return {
    session,
    sessions,
    status,
    error,
    prompts,
    running: status === 'thinking' || status === 'acting',
    setupMessage,
    send,
    stop,
    newChat,
    openSession,
    dismissPrompt,
  }
}
