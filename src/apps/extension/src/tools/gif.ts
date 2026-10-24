import { capture, putImage, toCss } from '../cdp/screenshot'
import { buildPalette, encodeGif, quantize, type GifFrame } from '../cdp/gif'
import { callContent } from '../background/content'
import { ToolError } from '../shared/errors'
import { prepareTab, result } from './common'
import { defineTool } from './types'

// Records a frame after each browser action on a tab, then exports an
// animated GIF with optional click markers, drag paths and step labels.

interface Frame {
  bitmap: ImageBitmap
  label: string
  /** Points are in CSS pixels of the viewport at capture time. */
  click?: [number, number]
  drag?: [[number, number], [number, number]]
  viewportWidth: number
  at: number
}

interface Recording {
  active: boolean
  frames: Frame[]
  startedAt: number
}

const MAX_FRAMES = 150
const recordings = new Map<number, Recording>()

export function isRecording(tabId: number): boolean {
  return recordings.get(tabId)?.active === true
}

async function grab(tabId: number, label: string, click?: [number, number], drag?: [[number, number], [number, number]]): Promise<void> {
  const rec = recordings.get(tabId)
  if (!rec?.active) return
  try {
    const shot = await capture(tabId)
    const blob = new Blob([Uint8Array.from(atob(shot.data), (c) => c.charCodeAt(0))], { type: shot.mimeType })
    const bitmap = await createImageBitmap(blob)
    rec.frames.push({ bitmap, label, click, drag, viewportWidth: shot.viewport.width, at: Date.now() })
    if (rec.frames.length > MAX_FRAMES) rec.frames.shift()?.bitmap.close()
  } catch {
    // Recording is best effort; never fail the action itself.
  }
}

/** Called by tools after an action so recordings include it. */
export async function recordAction(tabId: number, label: string, click?: [number, number], drag?: [[number, number], [number, number]]): Promise<void> {
  if (isRecording(tabId)) await grab(tabId, label, click, drag)
}

interface GifOptions {
  showClickIndicators?: boolean
  showDragPaths?: boolean
  showActionLabels?: boolean
  showProgressBar?: boolean
  showWatermark?: boolean
  quality?: number
}

function render(frames: Frame[], opts: GifOptions): { gif: Uint8Array; width: number; height: number } {
  const q = Math.min(30, Math.max(1, opts.quality ?? 10))
  const first = frames[0].bitmap
  const width = Math.min(first.width, Math.round(1100 - q * 20))
  const scale = width / first.width
  const height = Math.round(first.height * scale)
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const palette = buildPalette()
  const out: GifFrame[] = []
  frames.forEach((f, i) => {
    ctx.drawImage(f.bitmap, 0, 0, width, height)
    const k = width / f.viewportWidth // CSS px -> frame px
    if (opts.showDragPaths !== false && f.drag) {
      const [[x1, y1], [x2, y2]] = f.drag
      ctx.strokeStyle = 'rgba(217,98,43,0.95)'
      ctx.lineWidth = 3
      ctx.setLineDash([8, 6])
      ctx.beginPath()
      ctx.moveTo(x1 * k, y1 * k)
      ctx.lineTo(x2 * k, y2 * k)
      ctx.stroke()
      ctx.setLineDash([])
      const a = Math.atan2(y2 - y1, x2 - x1)
      ctx.beginPath()
      ctx.moveTo(x2 * k, y2 * k)
      ctx.lineTo(x2 * k - 12 * Math.cos(a - 0.5), y2 * k - 12 * Math.sin(a - 0.5))
      ctx.lineTo(x2 * k - 12 * Math.cos(a + 0.5), y2 * k - 12 * Math.sin(a + 0.5))
      ctx.closePath()
      ctx.fillStyle = 'rgba(217,98,43,0.95)'
      ctx.fill()
    }
    if (opts.showClickIndicators !== false && f.click) {
      const [x, y] = [f.click[0] * k, f.click[1] * k]
      ctx.strokeStyle = 'rgba(220,38,38,0.95)'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(x, y, 14, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = 'rgba(220,38,38,0.95)'
      ctx.beginPath()
      ctx.arc(x, y, 4, 0, Math.PI * 2)
      ctx.fill()
    }
    if (opts.showActionLabels !== false && f.label) {
      const text = `${i + 1}. ${f.label}`.slice(0, 110)
      ctx.font = '600 15px system-ui, sans-serif'
      ctx.fillStyle = 'rgba(0,0,0,0.72)'
      ctx.fillRect(0, height - 32, width, 32)
      ctx.fillStyle = '#ffffff'
      ctx.fillText(text, 10, height - 11)
    }
    if (opts.showProgressBar !== false && frames.length > 1) {
      ctx.fillStyle = 'rgba(217,98,43,1)'
      ctx.fillRect(0, 0, Math.round((width * (i + 1)) / frames.length), 4)
    }
    if (opts.showWatermark !== false) {
      ctx.font = '600 12px system-ui, sans-serif'
      ctx.fillStyle = 'rgba(255,255,255,0.85)'
      ctx.fillText('OpenChrome', width - 86, 20)
    }
    const img = ctx.getImageData(0, 0, width, height)
    const next = frames[i + 1]
    const delayCs = next ? Math.min(300, Math.max(60, (next.at - f.at) / 10)) : 250
    out.push({ width, height, indices: quantize(img.data, width, height), delayCs })
  })
  return { gif: encodeGif(out, palette), width, height }
}

function toBase64(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

export const gifCreator = defineTool<{
  action: 'start_recording' | 'stop_recording' | 'export' | 'clear'
  tabId?: number
  download?: boolean
  filename?: string
  coordinate?: [number, number]
  options?: GifOptions
}>({
  name: 'gif_creator',
  async execute({ action, tabId, download, filename, coordinate, options }) {
    const tab = await prepareTab(tabId, { activate: action === 'start_recording' })
    const id = tab.id
    switch (action) {
      case 'start_recording': {
        recordings.get(id)?.frames.forEach((f) => f.bitmap.close())
        recordings.set(id, { active: true, frames: [], startedAt: Date.now() })
        await grab(id, 'Start')
        return result(id, `Recording tab ${id}. Each browser action adds a frame. Call gif_creator with stop_recording, then export.`)
      }
      case 'stop_recording': {
        const rec = recordings.get(id)
        if (!rec?.active) throw new ToolError('invalid_args', `Tab ${id} is not being recorded.`)
        await grab(id, 'End')
        rec.active = false
        return result(id, `Stopped recording: ${rec.frames.length} frames over ${Math.round((Date.now() - rec.startedAt) / 1000)} seconds. Call gif_creator with export to create the GIF.`)
      }
      case 'clear': {
        recordings.get(id)?.frames.forEach((f) => f.bitmap.close())
        recordings.delete(id)
        return result(id, 'Recording cleared.')
      }
      case 'export': {
        const rec = recordings.get(id)
        if (!rec || rec.frames.length === 0) throw new ToolError('invalid_args', `No recorded frames for tab ${id}. Use start_recording first.`)
        const { gif, width, height } = render(rec.frames, options ?? {})
        const data = toBase64(gif)
        const imageId = putImage(data, 'image/gif', width, height)
        const notes: string[] = []
        if (download) {
          const name = (filename ?? `openchrome-${new Date().toISOString().replace(/[:.]/g, '-')}.gif`).replace(/[\\/:*?"<>|]/g, '_')
          const downloadId = await chrome.downloads.download({ url: `data:image/gif;base64,${data}`, filename: name.endsWith('.gif') ? name : `${name}.gif`, saveAs: false })
          notes.push(`Saved to Downloads as ${name} (download ${downloadId}).`)
        }
        if (coordinate) {
          const css = await toCss(id, coordinate)
          const target = await callContent<string>(id, { oc: 'drop_files', x: css[0], y: css[1], files: [{ name: filename ?? 'recording.gif', type: 'image/gif', data }] })
          notes.push(`Dropped onto ${target}.`)
        }
        return result(id, `Exported a ${rec.frames.length}-frame GIF (${width}x${height}, ${Math.round(gif.length / 1024)} kB; imageId ${imageId}). ${notes.join(' ')}`.trim())
      }
    }
  },
})
