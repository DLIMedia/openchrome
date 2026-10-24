import { ToolError, type ErrorCode } from '../shared/errors'
import type { ContentRequest, ContentResponse } from '../content/messages'
import { assertNoDialog, getOpenDialog } from '../cdp/debugger'

const CONTENT_TIMEOUT_MS = 15000

async function inject(tabId: number, frameId: number): Promise<void> {
  try {
    await chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, files: ['assets/content.js'] })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    if (/No tab with id/i.test(message)) throw new ToolError('tab_not_found', message)
    throw new ToolError('restricted_page', `Cannot run in this page: ${message}`)
  }
}

async function send<T>(tabId: number, frameId: number, msg: ContentRequest): Promise<ContentResponse<T> | undefined | 'timeout'> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), CONTENT_TIMEOUT_MS)
  })
  try {
    const reply = chrome.tabs.sendMessage(tabId, msg, { frameId }).then(
      (r) => r as ContentResponse<T> | undefined,
      () => undefined,
    )
    return await Promise.race([reply, timeout])
  } finally {
    clearTimeout(timer)
  }
}

/** Sends a command to the content script, injecting it if needed. */
export async function callContent<T>(tabId: number, msg: ContentRequest, frameId = 0): Promise<T> {
  assertNoDialog(tabId)
  let resp = await send<T>(tabId, frameId, msg)
  if (resp === undefined) {
    await inject(tabId, frameId)
    resp = await send<T>(tabId, frameId, msg)
  }
  if (resp === 'timeout') {
    assertNoDialog(tabId)
    if (!getOpenDialog(tabId)) throw new ToolError('timeout', 'The page did not respond in time (it may be busy or blocked by a dialog).')
  }
  if (resp === undefined || resp === 'timeout') throw new ToolError('internal_error', 'The page did not respond to OpenChrome.')
  if (!resp.ok) throw new ToolError(resp.code as ErrorCode, resp.message)
  return resp.data
}
