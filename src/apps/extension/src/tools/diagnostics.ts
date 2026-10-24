import { clearConsole, clearNetwork, getConsole, getNetwork } from '../cdp/debugger'
import { hostnameOf } from '../background/tabs'
import { ToolError } from '../shared/errors'
import { prepareTab, result } from './common'
import { defineTool } from './types'

function regex(pattern: string | undefined): RegExp | undefined {
  if (!pattern) return undefined
  try {
    return new RegExp(pattern, 'i')
  } catch (err) {
    throw new ToolError('invalid_args', `Invalid pattern: ${(err as Error).message}`)
  }
}

export const readConsole = defineTool<{ tabId?: number; onlyErrors?: boolean; pattern?: string; limit?: number; clear?: boolean; all_sites?: boolean }>({
  name: 'read_console_messages',
  async execute({ tabId, onlyErrors, pattern, limit = 100, clear, all_sites }) {
    const tab = await prepareTab(tabId)
    // Give replayed messages from Runtime.enable a moment to arrive on first attach.
    await new Promise((r) => setTimeout(r, 100))
    const host = hostnameOf(tab.url)
    const re = regex(pattern)
    let entries = getConsole(tab.id)
    if (!all_sites) entries = entries.filter((e) => !e.url || hostnameOf(e.url) === host)
    if (onlyErrors) entries = entries.filter((e) => e.level === 'error' || e.level === 'assert')
    if (re) entries = entries.filter((e) => re.test(e.text))
    const total = entries.length
    entries = entries.slice(-limit)
    if (clear) clearConsole(tab.id)
    if (entries.length === 0) return result(tab.id, `No matching console messages for ${host || 'this tab'}.`)
    const lines = entries.map((e) => `[${e.level}] ${e.text}${e.source !== 'console' ? ` (${e.source})` : ''}${e.location ? ` — ${e.location}` : ''}`)
    const head = total > entries.length ? `Showing the last ${entries.length} of ${total} messages.` : `${total} message${total === 1 ? '' : 's'}.`
    return result(tab.id, `${head}\n${lines.join('\n')}`)
  },
})

function size(bytes: number | undefined): string {
  if (bytes === undefined) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} kB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export const readNetwork = defineTool<{ tabId?: number; urlPattern?: string; onlyFailed?: boolean; limit?: number; clear?: boolean }>({
  name: 'read_network_requests',
  async execute({ tabId, urlPattern, onlyFailed, limit = 100, clear }) {
    const tab = await prepareTab(tabId)
    let entries = getNetwork(tab.id)
    if (urlPattern) entries = entries.filter((e) => e.url.includes(urlPattern))
    if (onlyFailed) entries = entries.filter((e) => e.failed || (e.status ?? 0) >= 400)
    const total = entries.length
    entries = entries.slice(-limit)
    if (clear) clearNetwork(tab.id)
    if (entries.length === 0) return result(tab.id, 'No matching network requests recorded for this tab (recording starts when OpenChrome first attaches to it).')
    const lines = entries.map((e) => {
      const status = e.failed ? `FAILED ${e.failed}` : e.status !== undefined ? String(e.status) : 'pending'
      const ms = e.finished ? ` ${e.finished - e.started}ms` : ''
      const sz = size(e.bytes)
      return `${e.method} ${status} ${e.type} ${e.url}${ms}${sz ? ` ${sz}` : ''}`
    })
    const head = total > entries.length ? `Showing the last ${entries.length} of ${total} requests.` : `${total} request${total === 1 ? '' : 's'}.`
    return result(tab.id, `${head}\n${lines.join('\n')}`)
  },
})
