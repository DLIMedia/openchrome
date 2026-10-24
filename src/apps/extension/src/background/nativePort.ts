import { HOST_NAME, type BridgeMessage } from '../shared/protocol'
import { executeTool } from '../tools/registry'
import { setGroupActivity } from './tabGroup'
import { clearPlan, setClientName } from '../permissions/manager'
import { cancelPrompts } from '../permissions/prompts'

export interface ConnectionState {
  connected: boolean
  lastError?: string
  since?: number
  hostVersion?: string
  clients: Record<string, string>
}

const STATE_KEY = 'connection'
const RECONNECT_ALARM = 'openchrome-reconnect'
const MAX_BACKOFF_MS = 30000

let port: chrome.runtime.Port | null = null
let backoff = 1000
let reconnectTimer: ReturnType<typeof setTimeout> | undefined
let state: ConnectionState = { connected: false, clients: {} }
let inFlight = 0

async function setState(patch: Partial<ConnectionState>): Promise<void> {
  state = { ...state, ...patch }
  await chrome.storage.session.set({ [STATE_KEY]: state })
}

export async function getConnectionState(): Promise<ConnectionState> {
  const data = await chrome.storage.session.get(STATE_KEY)
  return (data[STATE_KEY] as ConnectionState | undefined) ?? state
}

function post(msg: BridgeMessage): void {
  try {
    port?.postMessage(msg)
  } catch (err) {
    console.warn('[OpenChrome] post failed', err)
  }
}

/** Sends a log line to the native host log file. */
export function hostLog(level: BridgeMessage['level'], text: string): void {
  post({ type: 'log', level, text })
}

function browserName(): string {
  const brands = (navigator as Navigator & { userAgentData?: { brands: { brand: string; version: string }[] } }).userAgentData?.brands
  const brand = brands?.find((b) => !/Not.?A.?Brand|Chromium/i.test(b.brand)) ?? brands?.find((b) => b.brand === 'Chromium')
  return brand ? `${brand.brand} ${brand.version}` : navigator.userAgent
}

async function handleToolRequest(msg: BridgeMessage): Promise<void> {
  const id = msg.id!
  inFlight++
  const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => [])
  if (active) void setGroupActivity(active.windowId, 'working')
  try {
    const result = await executeTool(msg.tool ?? '', msg.args ?? {}, {
      source: 'mcp',
      clientId: msg.client_id,
      notifyWaiting: (extendMs) => post({ type: 'tool_progress', id, extend_ms: extendMs }),
    })
    post({ type: 'tool_response', id, result })
  } catch (err) {
    const e = err as { code?: string; message?: string }
    post({ type: 'tool_response', id, error: { code: e.code ?? 'internal_error', message: e.message ?? String(err) } })
  } finally {
    inFlight--
    if (inFlight === 0 && active) void setGroupActivity(active.windowId, 'done')
  }
}

function onMessage(msg: BridgeMessage): void {
  switch (msg.type) {
    case 'welcome':
      void setState({ connected: true, hostVersion: msg.version, lastError: undefined, since: Date.now() })
      backoff = 1000
      break
    case 'tool_request':
      void handleToolRequest(msg)
      break
    case 'client_connected':
      if (msg.client_id && msg.client_name) setClientName(msg.client_id, msg.client_name)
      void setState({ clients: { ...state.clients, [msg.client_id ?? '?']: msg.client_name ?? 'client' } })
      break
    case 'client_disconnected': {
      clearPlan(`client:${msg.client_id ?? 'default'}`)
      cancelPrompts(`mcp:${msg.client_id ?? '?'}`)
      const clients = { ...state.clients }
      delete clients[msg.client_id ?? '?']
      void setState({ clients })
      break
    }
    case 'ping':
      post({ type: 'pong', id: msg.id })
      break
    default:
      break
  }
}

function scheduleReconnect(): void {
  clearTimeout(reconnectTimer)
  reconnectTimer = setTimeout(connect, backoff)
  backoff = Math.min(backoff * 2, MAX_BACKOFF_MS)
}

export function connect(): void {
  if (port) return
  clearTimeout(reconnectTimer)
  let p: chrome.runtime.Port
  try {
    p = chrome.runtime.connectNative(HOST_NAME)
  } catch (err) {
    void setState({ connected: false, lastError: String(err), clients: {} })
    scheduleReconnect()
    return
  }
  port = p
  p.onMessage.addListener(onMessage)
  p.onDisconnect.addListener(() => {
    const error = chrome.runtime.lastError?.message ?? 'native host exited'
    port = null
    void setState({ connected: false, lastError: error, clients: {} })
    scheduleReconnect()
  })
  post({
    type: 'hello',
    version: chrome.runtime.getManifest().version,
    extension: { id: chrome.runtime.id, version: chrome.runtime.getManifest().version, browser: browserName() },
  })
}

/** Forces a fresh connection attempt (used by the options page). */
export function reconnect(): void {
  backoff = 1000
  if (port) {
    port.disconnect()
    port = null
  }
  connect()
}

export function initNativePort(): void {
  // Alarms wake the service worker so it can retry when no port keeps it alive.
  void chrome.alarms.create(RECONNECT_ALARM, { periodInMinutes: 0.5 })
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === RECONNECT_ALARM && !port) connect()
  })
  connect()
}
