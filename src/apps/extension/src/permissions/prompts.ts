import type { Decision, PromptRequest } from './types'

// Pending permission prompts. A presenter (the side panel) may claim a prompt;
// otherwise a small approval window opens.

interface Pending {
  req: PromptRequest
  resolve: (d: Decision | 'timeout') => void
  promise: Promise<Decision | 'timeout'>
  windowId?: number
  timer?: ReturnType<typeof setTimeout>
}

const pending = new Map<string, Pending>()
const windowToPrompt = new Map<number, string>()
let seq = 0

export type Presenter = (req: PromptRequest) => boolean
const presenters: Presenter[] = []

/** Lets a UI (the side panel) show prompts inline. Return true to claim one. */
export function addPresenter(p: Presenter): () => void {
  presenters.push(p)
  return () => {
    const i = presenters.indexOf(p)
    if (i >= 0) presenters.splice(i, 1)
  }
}

type Listener = () => void
const listeners = new Set<Listener>()
export function onPromptsChanged(fn: Listener): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
function changed(): void {
  for (const fn of listeners) fn()
}

export function getPrompt(id: string): PromptRequest | undefined {
  return pending.get(id)?.req
}

export function listPrompts(): PromptRequest[] {
  return [...pending.values()].map((p) => p.req)
}

function sameRequest(a: PromptRequest, b: Omit<PromptRequest, 'id' | 'createdAt'>): boolean {
  return !a.onceOnly && !b.onceOnly && !a.plan && !b.plan && a.domain === b.domain && a.type === b.type && a.source === b.source
}

/** Asks the user and resolves with their decision (or "timeout"). */
export function requestDecision(input: Omit<PromptRequest, 'id' | 'createdAt'>, timeoutSec: number): Promise<Decision | 'timeout'> {
  for (const p of pending.values()) if (sameRequest(p.req, input)) return p.promise

  const req: PromptRequest = { ...input, id: `p${++seq}-${Date.now().toString(36)}`, createdAt: Date.now() }
  let resolve!: (d: Decision | 'timeout') => void
  const promise = new Promise<Decision | 'timeout'>((r) => (resolve = r))
  const entry: Pending = { req, resolve, promise }
  pending.set(req.id, entry)
  entry.timer = setTimeout(() => finish(req.id, 'timeout'), timeoutSec * 1000)
  changed()

  if (!presenters.some((p) => p(req))) void openWindow(entry)
  return promise
}

async function openWindow(entry: Pending): Promise<void> {
  try {
    const win = await chrome.windows.create({
      url: chrome.runtime.getURL(`approve.html?id=${encodeURIComponent(entry.req.id)}`),
      type: 'popup',
      width: 480,
      height: entry.req.plan ? 560 : 440,
      focused: true,
    })
    if (win.id !== undefined) {
      entry.windowId = win.id
      windowToPrompt.set(win.id, entry.req.id)
    }
  } catch (err) {
    console.warn('[OpenChrome] could not open the approval window', err)
    finish(entry.req.id, 'deny')
  }
}

function finish(id: string, decision: Decision | 'timeout'): void {
  const entry = pending.get(id)
  if (!entry) return
  pending.delete(id)
  clearTimeout(entry.timer)
  if (entry.windowId !== undefined) {
    windowToPrompt.delete(entry.windowId)
    void chrome.windows.remove(entry.windowId).catch(() => undefined)
  }
  entry.resolve(decision)
  changed()
}

/** Called by the approval UI. */
export function answerPrompt(id: string, decision: Decision): boolean {
  if (!pending.has(id)) return false
  finish(id, decision)
  return true
}

/** Denies every pending prompt from a source (for example when an agent run is stopped). */
export function cancelPrompts(source?: string): void {
  for (const [id, p] of pending) if (!source || p.req.source === source) finish(id, 'deny')
}

export function initPrompts(): void {
  chrome.windows.onRemoved.addListener((windowId) => {
    const id = windowToPrompt.get(windowId)
    if (id) {
      windowToPrompt.delete(windowId)
      const entry = pending.get(id)
      if (entry) entry.windowId = undefined
      finish(id, 'deny')
    }
  })
}
