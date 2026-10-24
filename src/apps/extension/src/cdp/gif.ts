// Minimal animated GIF89a encoder: a fixed 6x7x6 color cube palette (252
// colors, good enough for UI screenshots) shared by all frames, and LZW.

export interface GifFrame {
  width: number
  height: number
  /** Palette index per pixel. */
  indices: Uint8Array
  /** Frame delay in hundredths of a second. */
  delayCs: number
}

const R = 6
const G = 7
const B = 6

export function buildPalette(): Uint8Array {
  const pal = new Uint8Array(256 * 3)
  let i = 0
  for (let r = 0; r < R; r++)
    for (let g = 0; g < G; g++)
      for (let b = 0; b < B; b++) {
        pal[i++] = Math.round((r * 255) / (R - 1))
        pal[i++] = Math.round((g * 255) / (G - 1))
        pal[i++] = Math.round((b * 255) / (B - 1))
      }
  return pal
}

/** Maps RGBA pixels to palette indices with light ordered dithering. */
export function quantize(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height)
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const p = y * width + x
      const t = (bayer[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 0.8
      const q = (v: number, n: number) => Math.min(n - 1, Math.max(0, Math.round((v / 255) * (n - 1) + t)))
      out[p] = q(rgba[p * 4], R) * G * B + q(rgba[p * 4 + 1], G) * B + q(rgba[p * 4 + 2], B)
    }
  return out
}

/** GIF LZW compression (variable code size, 12-bit maximum). */
export function lzwEncode(indices: Uint8Array, minCodeSize = 8): Uint8Array {
  const clearCode = 1 << minCodeSize
  const eoiCode = clearCode + 1
  let codeSize = minCodeSize + 1
  let nextCode = eoiCode + 1
  let table = new Map<number, number>()
  const bytes: number[] = []
  let cur = 0
  let curBits = 0
  const emit = (code: number) => {
    cur |= code << curBits
    curBits += codeSize
    while (curBits >= 8) {
      bytes.push(cur & 0xff)
      cur >>>= 8
      curBits -= 8
    }
  }
  emit(clearCode)
  if (indices.length === 0) {
    emit(eoiCode)
    if (curBits > 0) bytes.push(cur & 0xff)
    return Uint8Array.from(bytes)
  }
  let prefix = indices[0]
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i]
    const key = (prefix << 8) | k
    const found = table.get(key)
    if (found !== undefined) {
      prefix = found
      continue
    }
    emit(prefix)
    if (nextCode === 4096) {
      emit(clearCode)
      codeSize = minCodeSize + 1
      nextCode = eoiCode + 1
      table = new Map()
    } else {
      if (nextCode >= 1 << codeSize) codeSize++
      table.set(key, nextCode++)
    }
    prefix = k
  }
  emit(prefix)
  emit(eoiCode)
  if (curBits > 0) bytes.push(cur & 0xff)
  return Uint8Array.from(bytes)
}

export function encodeGif(frames: GifFrame[], palette = buildPalette()): Uint8Array {
  if (frames.length === 0) throw new Error('no frames')
  const { width, height } = frames[0]
  const out: number[] = []
  const u16 = (n: number) => out.push(n & 0xff, (n >> 8) & 0xff)
  for (const c of 'GIF89a') out.push(c.charCodeAt(0))
  u16(width)
  u16(height)
  out.push(0xf7, 0, 0) // global color table, 8-bit, 256 entries
  for (const v of palette) out.push(v)
  // Loop forever (NETSCAPE2.0 application extension).
  out.push(0x21, 0xff, 0x0b)
  for (const c of 'NETSCAPE2.0') out.push(c.charCodeAt(0))
  out.push(0x03, 0x01, 0x00, 0x00, 0x00)
  for (const f of frames) {
    out.push(0x21, 0xf9, 0x04, 0x00)
    u16(Math.max(2, Math.round(f.delayCs)))
    out.push(0x00, 0x00)
    out.push(0x2c)
    u16(0)
    u16(0)
    u16(f.width)
    u16(f.height)
    out.push(0x00)
    out.push(8)
    const data = lzwEncode(f.indices, 8)
    for (let i = 0; i < data.length; i += 255) {
      const chunk = data.subarray(i, i + 255)
      out.push(chunk.length)
      for (const b of chunk) out.push(b)
    }
    out.push(0x00)
  }
  out.push(0x3b)
  return Uint8Array.from(out)
}
