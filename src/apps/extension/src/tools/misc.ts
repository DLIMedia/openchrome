import { callContent } from '../background/content'
import { getTab } from '../background/tabs'
import { handleDialog, send } from '../cdp/debugger'
import { getStoredImage, toCss, toScreenshot } from '../cdp/screenshot'
import type { FindCandidate } from '../content/find'
import type { ElementPoint } from '../content/elements'
import { createProvider, getAgentSettings } from '../agent/settings'
import { ToolError } from '../shared/errors'
import { text } from '../shared/protocol'
import { prepareTab, result } from './common'
import { defineTool } from './types'

export const resizeWindow = defineTool<{ width: number; height: number; tabId?: number }>({
  name: 'resize_window',
  async execute({ width, height, tabId }) {
    const tab = await getTab(tabId)
    const win = await chrome.windows.get(tab.windowId)
    if (win.state !== 'normal') await chrome.windows.update(tab.windowId, { state: 'normal' })
    const updated = await chrome.windows.update(tab.windowId, { width, height })
    return text(`Resized window ${tab.windowId} to ${updated.width}x${updated.height}.`)
  },
})

export const handleDialogTool = defineTool<{ accept: boolean; promptText?: string; tabId?: number }>({
  name: 'handle_dialog',
  async execute({ accept, promptText, tabId }) {
    const tab = await getTab(tabId)
    const d = await handleDialog(tab.id!, accept, promptText)
    return text(`${accept ? 'Accepted' : 'Dismissed'} the ${d.type} dialog "${d.message}"${promptText !== undefined && accept ? ` with "${promptText}"` : ''}.`)
  },
})

const FIND_SYSTEM = `You locate elements on web pages. You get a user's description and a list of page elements, one per line, each with a ref like [ref_12]. Reply with the matching elements, best match first, at most 20, one per line in the form:
ref_12 | short reason
Reply with exactly NONE if nothing matches. Do not add any other text.`

async function modelFind(tabId: number, query: string): Promise<{ ref: string; reason: string }[] | undefined> {
  const settings = await getAgentSettings()
  const provider = createProvider(settings)
  if (typeof provider === 'string' || !provider.complete) return undefined
  const tree = await callContent<string>(tabId, { oc: 'tree_for_model', maxChars: 60000 })
  const reply = await provider.complete(FIND_SYSTEM, `Find: ${query}\n\nPage elements:\n${tree}`, 800)
  if (/^\s*NONE\s*$/i.test(reply)) return []
  const out: { ref: string; reason: string }[] = []
  for (const line of reply.split('\n')) {
    const m = /(ref_\d+)\s*\|?\s*(.*)$/.exec(line.trim())
    if (m && !out.some((o) => o.ref === m[1])) out.push({ ref: m[1], reason: m[2].trim() })
  }
  // An unusable reply (no refs, not NONE) falls back to keyword search.
  return out.length ? out.slice(0, 20) : undefined
}

export const find = defineTool<{ query: string; tabId?: number }>({
  name: 'find',
  async execute({ query, tabId }) {
    const tab = await prepareTab(tabId)
    let picked: { ref: string; reason: string }[] | undefined
    let note = ''
    try {
      picked = await modelFind(tab.id, query)
    } catch (err) {
      note = ` (model search failed: ${(err as Error).message}; used keyword search)`
    }
    if (picked) {
      if (picked.length === 0) return result(tab.id, `No elements match "${query}". Try different words, or read_page to see the whole page.`)
      const rows: string[] = []
      for (const p of picked) {
        try {
          const pt = await callContent<ElementPoint>(tab.id, { oc: 'element_point', ref: p.ref, scroll: false })
          const pos = pt.inViewport ? await toScreenshot(tab.id, [pt.x, pt.y]) : null
          rows.push(`${p.ref} | ${pt.description} | ${pos ? `(${pos[0]}, ${pos[1]})` : 'offscreen'}${p.reason ? ` | ${p.reason}` : ''}`)
        } catch {
          // The model named a ref that does not exist; skip it.
        }
      }
      if (rows.length) return result(tab.id, `${rows.length} match${rows.length === 1 ? '' : 'es'}, best first:\n${rows.join('\n')}`)
    }
    const r = await callContent<{ total: number; matches: FindCandidate[] }>(tab.id, { oc: 'find', query, limit: 20 })
    if (r.matches.length === 0) return result(tab.id, `No elements match "${query}". Try different words, or read_page to see the whole page.${note}`)
    const rows = await Promise.all(
      r.matches.map(async (m) => {
        const pos = m.center ? await toScreenshot(tab.id, m.center) : null
        return `${m.ref} | ${m.line.replace(/ \[ref_\d+\]/, '')} | ${pos ? `(${pos[0]}, ${pos[1]})` : 'no position'}`
      }),
    )
    const head = r.total > r.matches.length ? `${r.total} matches; showing the best ${r.matches.length}. Refine the query to narrow it down.` : `${r.matches.length} match${r.matches.length === 1 ? '' : 'es'}, best first:`
    return result(tab.id, `${head}${note}\n${rows.join('\n')}`)
  },
})

export const fileUpload = defineTool<{ paths: string[]; ref: string; tabId?: number }>({
  name: 'file_upload',
  async execute({ paths, ref, tabId }) {
    const tab = await prepareTab(tabId)
    for (const p of paths) {
      if (!/^(\/|[A-Za-z]:[\\/]|\\\\)/.test(p)) throw new ToolError('invalid_args', `"${p}" is not an absolute path.`)
    }
    const token = `m${Date.now()}${Math.random().toString(36).slice(2, 8)}`
    const info = await callContent<{ tag: string; type: string | null }>(tab.id, { oc: 'mark_ref', ref, token })
    if (info.tag !== 'input' || info.type !== 'file') throw new ToolError('invalid_args', `${ref} is not a file input (it is a <${info.tag}>).`)
    const found = await send<any>(tab.id, 'Runtime.evaluate', {
      expression: `(() => {
        const sel = '[data-openchrome-mark="${token}"]';
        const visit = (root) => {
          const hit = root.querySelector(sel);
          if (hit) return hit;
          for (const el of root.querySelectorAll('*')) if (el.shadowRoot) { const h = visit(el.shadowRoot); if (h) return h; }
          return null;
        };
        return visit(document);
      })()`,
      returnByValue: false,
    })
    const objectId = found.result?.objectId
    if (!objectId) throw new ToolError('element_not_found', `Could not locate ${ref} for upload (inputs inside closed shadow roots or frames are not supported).`)
    await send(tab.id, 'DOM.setFileInputFiles', { files: paths, objectId })
    return result(tab.id, `Attached ${paths.length} file${paths.length === 1 ? '' : 's'} to ${ref}: ${paths.map((p) => p.split(/[\\/]/).pop()).join(', ')}.`)
  },
})

export const uploadImage = defineTool<{ imageId: string; ref?: string; coordinate?: [number, number]; filename?: string; tabId?: number }>({
  name: 'upload_image',
  async execute({ imageId, ref, coordinate, filename, tabId }) {
    const img = getStoredImage(imageId)
    if (!img) throw new ToolError('invalid_args', `Unknown imageId "${imageId}". Images are kept for the 30 most recent captures.`)
    if (!ref && !coordinate) throw new ToolError('invalid_args', 'upload_image needs ref (file input) or coordinate (drop target).')
    const tab = await prepareTab(tabId, { activate: Boolean(coordinate) })
    const ext = img.mimeType === 'image/png' ? 'png' : img.mimeType === 'image/gif' ? 'gif' : 'jpg'
    const file = { name: filename ?? `image.${ext}`, type: img.mimeType, data: img.data }
    if (ref) {
      const target = await callContent<string>(tab.id, { oc: 'set_files', ref, files: [file] })
      return result(tab.id, `Uploaded ${file.name} (${img.width}x${img.height}) into ${target}.`)
    }
    const css = await toCss(tab.id, coordinate!)
    const target = await callContent<string>(tab.id, { oc: 'drop_files', x: css[0], y: css[1], files: [file] })
    return result(tab.id, `Dropped ${file.name} onto ${target}.`)
  },
})
