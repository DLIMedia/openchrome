import { send } from './debugger'

// Screenshots are scaled so the long edge is at most MAX_EDGE and the area at
// most MAX_PIXELS, which keeps vision token cost bounded. Coordinates the
// model sends back are in screenshot pixels and are mapped to CSS pixels.
export const MAX_EDGE = 1568
export const MAX_PIXELS = 1_150_000

export interface Viewport {
  width: number
  height: number
  dpr: number
  scrollX: number
  scrollY: number
}

export interface ScreenshotScale {
  /** Screenshot size in pixels. */
  width: number
  height: number
  /** CSS pixels per screenshot pixel. */
  factor: number
}

export function computeScale(cssWidth: number, cssHeight: number): ScreenshotScale {
  const s = Math.min(1, MAX_EDGE / Math.max(cssWidth, cssHeight), Math.sqrt(MAX_PIXELS / (cssWidth * cssHeight)))
  const width = Math.max(1, Math.floor(cssWidth * s))
  const height = Math.max(1, Math.floor(cssHeight * s))
  return { width, height, factor: cssWidth / width }
}

export async function getViewport(tabId: number): Promise<Viewport> {
  const m = await send<any>(tabId, 'Page.getLayoutMetrics')
  const v = m.cssVisualViewport ?? m.visualViewport
  const layout = m.cssLayoutViewport ?? m.layoutViewport
  const dprResult = await send<any>(tabId, 'Runtime.evaluate', { expression: 'window.devicePixelRatio', returnByValue: true })
  return {
    width: Math.round(v.clientWidth),
    height: Math.round(v.clientHeight),
    dpr: Number(dprResult?.result?.value) || 1,
    scrollX: layout?.pageX ?? 0,
    scrollY: layout?.pageY ?? 0,
  }
}

/** Maps a screenshot coordinate to CSS pixels for the current viewport. */
export async function toCss(tabId: number, point: [number, number]): Promise<[number, number]> {
  const vp = await getViewport(tabId)
  const scale = computeScale(vp.width, vp.height)
  return [Math.round(point[0] * scale.factor * 10) / 10, Math.round(point[1] * scale.factor * 10) / 10]
}

/** Maps CSS pixels to screenshot pixels. */
export async function toScreenshot(tabId: number, point: [number, number]): Promise<[number, number]> {
  const vp = await getViewport(tabId)
  const scale = computeScale(vp.width, vp.height)
  return [Math.round(point[0] / scale.factor), Math.round(point[1] / scale.factor)]
}

function base64ToBlob(b64: string, type: string): Blob {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type })
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk))
  return btoa(bin)
}

export interface Captured {
  data: string
  mimeType: string
  width: number
  height: number
  viewport: Viewport
  imageId: string
}

const JPEG_QUALITY = 0.85
const MAX_STORED = 30
const imageStore = new Map<string, { data: string; mimeType: string; width: number; height: number; at: number }>()
let imageSeq = 0

function storeImage(data: string, mimeType: string, width: number, height: number): string {
  const id = `img_${++imageSeq}`
  imageStore.set(id, { data, mimeType, width, height, at: Date.now() })
  if (imageStore.size > MAX_STORED) imageStore.delete(imageStore.keys().next().value!)
  return id
}

export function getStoredImage(id: string) {
  return imageStore.get(id)
}

/** Stores an externally produced image (for example a GIF export). */
export function putImage(data: string, mimeType: string, width: number, height: number): string {
  return storeImage(data, mimeType, width, height)
}

/**
 * Captures the viewport. With region (CSS pixels, viewport-relative) returns
 * that area at up to native resolution instead (the "zoom" action).
 */
export async function capture(tabId: number, region?: { x: number; y: number; width: number; height: number }): Promise<Captured> {
  const vp = await getViewport(tabId)
  const raw = await send<{ data: string }>(tabId, 'Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, fromSurface: true })
  const bitmap = await createImageBitmap(base64ToBlob(raw.data, 'image/png'))
  // Device pixels per CSS pixel as actually captured.
  const ratio = bitmap.width / vp.width

  let sx = 0
  let sy = 0
  let sw = bitmap.width
  let sh = bitmap.height
  let outW: number
  let outH: number
  if (region) {
    sx = Math.max(0, Math.round(region.x * ratio))
    sy = Math.max(0, Math.round(region.y * ratio))
    sw = Math.max(1, Math.min(bitmap.width - sx, Math.round(region.width * ratio)))
    sh = Math.max(1, Math.min(bitmap.height - sy, Math.round(region.height * ratio)))
    const s = Math.min(1, MAX_EDGE / Math.max(sw, sh), Math.sqrt(MAX_PIXELS / (sw * sh)))
    outW = Math.max(1, Math.floor(sw * s))
    outH = Math.max(1, Math.floor(sh * s))
  } else {
    const scale = computeScale(vp.width, vp.height)
    outW = scale.width
    outH = scale.height
  }

  const canvas = new OffscreenCanvas(outW, outH)
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, outW, outH)
  bitmap.close()
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY })
  const data = await blobToBase64(blob)
  const imageId = storeImage(data, 'image/jpeg', outW, outH)
  return { data, mimeType: 'image/jpeg', width: outW, height: outH, viewport: vp, imageId }
}
