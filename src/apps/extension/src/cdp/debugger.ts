import { ToolError } from '../shared/errors'

// Chrome DevTools Protocol sessions via chrome.debugger, one per tab.
// While attached, Chrome shows an "OpenChrome started debugging this browser"
// bar. Sessions detach after IDLE_DETACH_MS without tool use.

const PROTOCOL_VERSION = '1.3'
const IDLE_DETACH_MS = 5 * 60 * 1000
const MAX_CONSOLE = 1000
const MAX_NETWORK = 1000

export interface ConsoleEntry {
  level: string
  text: string
  url: string
  source: string
  timestamp: number
  location?: string
}

export interface NetworkEntry {
  requestId: string
  method: string
  url: string
  type: string
  status?: number
  statusText?: string
  mimeType?: string
  failed?: string
  bytes?: number
  started: number
  finished?: number
  pageUrl: string
}

export interface DialogInfo {
  type: 'alert' | 'confirm' | 'prompt' | 'beforeunload'
  message: string
  defaultPrompt?: string
  url: string
  openedAt: number
}

interface Session {
  attached: Promise<void>
  console: ConsoleEntry[]
  network: Map<string, NetworkEntry>
  networkOrder: string[]
  dialog?: DialogInfo
  /** Dialogs auto-handled since the last tool call reported them. */
  handledDialogs: string[]
  pageUrl: string
  idleTimer?: ReturnType<typeof setTimeout>
}

const sessions = new Map<number, Session>()
type EventListener = (tabId: number, method: string, params: any) => void
const listeners = new Set<EventListener>()

export function onCdpEvent(fn: EventListener): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function touch(tabId: number, s: Session): void {
  clearTimeout(s.idleTimer)
  s.idleTimer = setTimeout(() => void detach(tabId), IDLE_DETACH_MS)
}

function lastErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

async function doAttach(tabId: number, s: Session): Promise<void> {
  try {
    await chrome.debugger.attach({ tabId }, PROTOCOL_VERSION)
  } catch (err) {
    const msg = lastErrorMessage(err)
    if (!/already attached/i.test(msg)) {
      sessions.delete(tabId)
      if (/Cannot access|cannot attach|chrome:\/\/|Cannot attach to this target/i.test(msg)) {
        throw new ToolError('restricted_page', `OpenChrome cannot control this page: ${msg}`)
      }
      throw new ToolError('debugger_attach_failed', `Could not attach to tab ${tabId}: ${msg}. Close DevTools for this tab and try again.`)
    }
  }
  const tab = await chrome.tabs.get(tabId).catch(() => undefined)
  s.pageUrl = tab?.url ?? ''
  await Promise.all([
    rawSend(tabId, 'Page.enable'),
    rawSend(tabId, 'Runtime.enable'),
    rawSend(tabId, 'Log.enable'),
    rawSend(tabId, 'Network.enable', { maxTotalBufferSize: 1_000_000, maxResourceBufferSize: 100_000 }),
  ]).catch(() => undefined)
}

function rawSend<T = any>(tabId: number, method: string, params?: object): Promise<T> {
  return chrome.debugger.sendCommand({ tabId }, method, params) as Promise<T>
}

/** Attaches the debugger to a tab if needed. */
export async function attach(tabId: number): Promise<void> {
  let s = sessions.get(tabId)
  if (!s) {
    s = { attached: Promise.resolve(), console: [], network: new Map(), networkOrder: [], handledDialogs: [], pageUrl: '' }
    sessions.set(tabId, s)
    s.attached = doAttach(tabId, s)
  }
  await s.attached
  touch(tabId, s)
}

export async function detach(tabId: number): Promise<void> {
  const s = sessions.get(tabId)
  if (!s) return
  clearTimeout(s.idleTimer)
  sessions.delete(tabId)
  await chrome.debugger.detach({ tabId }).catch(() => undefined)
}

export async function detachAll(): Promise<void> {
  await Promise.all([...sessions.keys()].map(detach))
}

export function attachedTabs(): number[] {
  return [...sessions.keys()]
}

export function isAttached(tabId: number): boolean {
  return sessions.has(tabId)
}

/** Sends a CDP command, attaching first. */
export async function send<T = any>(tabId: number, method: string, params?: object): Promise<T> {
  await attach(tabId)
  try {
    return await rawSend<T>(tabId, method, params)
  } catch (err) {
    const msg = lastErrorMessage(err)
    if (/not attached|Detached/i.test(msg)) {
      sessions.delete(tabId)
      await attach(tabId)
      return rawSend<T>(tabId, method, params)
    }
    throw new ToolError('internal_error', `${method} failed: ${msg}`)
  }
}

/** Thrown by sendInput when a JavaScript dialog interrupts an input sequence. */
export class DialogInterrupt extends Error {
  constructor(public dialog: DialogInfo) {
    super(`A JavaScript ${dialog.type} dialog opened: "${dialog.message}"`)
  }
}

const dialogWaiters = new Map<number, Set<() => void>>()

function notifyDialog(tabId: number): void {
  for (const fn of dialogWaiters.get(tabId) ?? []) fn()
  dialogWaiters.delete(tabId)
}

/**
 * Sends an input command. CDP input calls do not return while a dialog is
 * open, so the call is raced against a dialog opening.
 */
export async function sendInput(tabId: number, method: string, params?: object): Promise<void> {
  const open = getOpenDialog(tabId)
  if (open) throw new DialogInterrupt(open)
  let cancel = () => {}
  const opened = new Promise<void>((resolve) => {
    const set = dialogWaiters.get(tabId) ?? new Set()
    set.add(resolve)
    dialogWaiters.set(tabId, set)
    cancel = () => set.delete(resolve)
  })
  try {
    await Promise.race([send(tabId, method, params), opened])
  } finally {
    cancel()
  }
  const now = getOpenDialog(tabId)
  if (now) throw new DialogInterrupt(now)
}

export function getOpenDialog(tabId: number): DialogInfo | undefined {
  return sessions.get(tabId)?.dialog
}

/** Returns and clears notes about dialogs that were handled automatically. */
export function takeHandledDialogs(tabId: number): string[] {
  const s = sessions.get(tabId)
  if (!s) return []
  const notes = s.handledDialogs
  s.handledDialogs = []
  return notes
}

/** Throws dialog_open when a JavaScript dialog is blocking the tab. */
export function assertNoDialog(tabId: number): void {
  const d = getOpenDialog(tabId)
  if (d) {
    throw new ToolError(
      'dialog_open',
      `A JavaScript ${d.type} dialog is open on tab ${tabId}: "${d.message}". Use handle_dialog to accept or dismiss it before doing anything else on this tab.`,
    )
  }
}

export async function handleDialog(tabId: number, accept: boolean, promptText?: string): Promise<DialogInfo> {
  const s = sessions.get(tabId)
  const d = s?.dialog
  if (!s || !d) throw new ToolError('invalid_args', `No JavaScript dialog is open on tab ${tabId}.`)
  await rawSend(tabId, 'Page.handleJavaScriptDialog', { accept, ...(promptText !== undefined ? { promptText } : {}) })
  s.dialog = undefined
  return d
}

// When true for a tab, beforeunload dialogs are accepted automatically (set by navigate).
const autoAcceptBeforeUnload = new Set<number>()
export function setAutoAcceptBeforeUnload(tabId: number, on: boolean): void {
  if (on) autoAcceptBeforeUnload.add(tabId)
  else autoAcceptBeforeUnload.delete(tabId)
}

export function getConsole(tabId: number): ConsoleEntry[] {
  return sessions.get(tabId)?.console ?? []
}

export function clearConsole(tabId: number): void {
  const s = sessions.get(tabId)
  if (s) s.console = []
}

export function getNetwork(tabId: number): NetworkEntry[] {
  const s = sessions.get(tabId)
  if (!s) return []
  return s.networkOrder.map((id) => s.network.get(id)!).filter(Boolean)
}

export function clearNetwork(tabId: number): void {
  const s = sessions.get(tabId)
  if (s) {
    s.network.clear()
    s.networkOrder = []
  }
}

function formatRemote(arg: any): string {
  if (!arg) return ''
  if (arg.type === 'string') return arg.value
  if (arg.unserializableValue) return arg.unserializableValue
  if ('value' in arg) {
    try {
      return typeof arg.value === 'object' ? JSON.stringify(arg.value) : String(arg.value)
    } catch {
      return String(arg.value)
    }
  }
  if (arg.preview?.properties) {
    const props = arg.preview.properties.map((p: any) => `${p.name}: ${p.value ?? p.type}`).join(', ')
    return arg.subtype === 'array' ? `[${props}]` : `{${props}}`
  }
  return arg.description ?? arg.type ?? ''
}

function pushConsole(s: Session, entry: ConsoleEntry): void {
  s.console.push(entry)
  if (s.console.length > MAX_CONSOLE) s.console.shift()
}

function onEvent(source: chrome.debugger.Debuggee, method: string, params: any): void {
  const tabId = source.tabId
  if (tabId === undefined) return
  const s = sessions.get(tabId)
  if (!s) return
  switch (method) {
    case 'Runtime.consoleAPICalled': {
      const frame = params.stackTrace?.callFrames?.[0]
      pushConsole(s, {
        level: params.type === 'warning' ? 'warn' : params.type,
        text: (params.args ?? []).map(formatRemote).join(' '),
        url: s.pageUrl,
        source: 'console',
        timestamp: Date.now(),
        location: frame ? `${frame.url}:${frame.lineNumber + 1}` : undefined,
      })
      break
    }
    case 'Runtime.exceptionThrown': {
      const d = params.exceptionDetails
      pushConsole(s, {
        level: 'error',
        text: d?.exception?.description ?? d?.text ?? 'Uncaught exception',
        url: s.pageUrl,
        source: 'exception',
        timestamp: Date.now(),
        location: d?.url ? `${d.url}:${(d.lineNumber ?? 0) + 1}` : undefined,
      })
      break
    }
    case 'Log.entryAdded': {
      const e = params.entry
      pushConsole(s, { level: e.level === 'warning' ? 'warn' : e.level, text: e.text, url: s.pageUrl, source: e.source, timestamp: Date.now(), location: e.url })
      break
    }
    case 'Network.requestWillBeSent': {
      const r = params.request
      const existing = s.network.get(params.requestId)
      const entry: NetworkEntry = {
        requestId: params.requestId,
        method: r.method,
        url: r.url,
        type: (params.type ?? 'Other').toLowerCase(),
        started: Date.now(),
        pageUrl: s.pageUrl,
      }
      if (existing && params.redirectResponse) {
        // Record the redirect hop as its own entry.
        const hop = { ...existing, requestId: `${params.requestId}:${existing.url}`, status: params.redirectResponse.status, finished: Date.now() }
        s.network.set(hop.requestId, hop)
        s.networkOrder.push(hop.requestId)
      }
      if (!existing) s.networkOrder.push(params.requestId)
      s.network.set(params.requestId, entry)
      if (s.networkOrder.length > MAX_NETWORK) {
        const old = s.networkOrder.shift()!
        s.network.delete(old)
      }
      break
    }
    case 'Network.responseReceived': {
      const e = s.network.get(params.requestId)
      if (e) {
        e.status = params.response.status
        e.statusText = params.response.statusText
        e.mimeType = params.response.mimeType
      }
      break
    }
    case 'Network.loadingFinished': {
      const e = s.network.get(params.requestId)
      if (e) {
        e.finished = Date.now()
        e.bytes = params.encodedDataLength
      }
      break
    }
    case 'Network.loadingFailed': {
      const e = s.network.get(params.requestId)
      if (e) {
        e.finished = Date.now()
        e.failed = params.blockedReason ? `${params.errorText} (${params.blockedReason})` : params.corsErrorStatus ? `${params.errorText} (CORS: ${params.corsErrorStatus.corsError})` : params.errorText
      }
      break
    }
    case 'Page.frameNavigated':
      if (!params.frame.parentId) s.pageUrl = params.frame.url
      break
    case 'Page.javascriptDialogOpening': {
      const info: DialogInfo = { type: params.type, message: params.message, defaultPrompt: params.defaultPrompt, url: params.url, openedAt: Date.now() }
      if (params.type === 'alert') {
        // Alerts carry no decision; accept them so the page keeps running.
        void rawSend(tabId, 'Page.handleJavaScriptDialog', { accept: true }).catch(() => undefined)
        s.handledDialogs.push(`An alert dialog appeared and was dismissed: "${params.message}"`)
      } else if (params.type === 'beforeunload' && autoAcceptBeforeUnload.has(tabId)) {
        void rawSend(tabId, 'Page.handleJavaScriptDialog', { accept: true }).catch(() => undefined)
        s.handledDialogs.push('A "leave this page?" dialog appeared and was accepted to continue navigation.')
      } else {
        s.dialog = info
        notifyDialog(tabId)
      }
      break
    }
    case 'Page.javascriptDialogClosed':
      s.dialog = undefined
      break
  }
  for (const fn of listeners) fn(tabId, method, params)
}

/** Registers debugger and tab listeners. Called once from the service worker. */
export function initDebugger(): void {
  chrome.debugger.onEvent.addListener(onEvent)
  chrome.debugger.onDetach.addListener(onDetach)
  chrome.tabs.onRemoved.addListener(onTabRemoved)
}

function onDetach(source: chrome.debugger.Debuggee, reason: string): void {
  if (source.tabId === undefined) return
  const s = sessions.get(source.tabId)
  if (s) clearTimeout(s.idleTimer)
  sessions.delete(source.tabId)
  if (reason === 'canceled_by_user') console.info('[OpenChrome] debugging cancelled by the user for tab', source.tabId)
}

function onTabRemoved(tabId: number): void {
  const s = sessions.get(tabId)
  if (s) clearTimeout(s.idleTimer)
  sessions.delete(tabId)
  autoAcceptBeforeUnload.delete(tabId)
}
