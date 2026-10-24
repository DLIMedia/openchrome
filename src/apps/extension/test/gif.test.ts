import { describe, expect, it } from 'vitest'
import { buildPalette, encodeGif, lzwEncode, quantize } from '../src/cdp/gif'

/** Reference GIF LZW decoder used to verify the encoder. */
function lzwDecode(data: Uint8Array, minCodeSize: number, expected: number): number[] {
  const clear = 1 << minCodeSize
  const eoi = clear + 1
  let size = minCodeSize + 1
  let dict: number[][] = []
  const reset = () => {
    dict = []
    for (let i = 0; i < clear; i++) dict[i] = [i]
    dict[clear] = []
    dict[eoi] = []
    size = minCodeSize + 1
  }
  reset()
  const out: number[] = []
  let bitPos = 0
  const read = () => {
    let code = 0
    for (let i = 0; i < size; i++) {
      const byte = data[(bitPos + i) >> 3]
      if ((byte >> ((bitPos + i) & 7)) & 1) code |= 1 << i
    }
    bitPos += size
    return code
  }
  let prev: number[] | null = null
  while (out.length < expected + 1) {
    const code = read()
    if (code === clear) {
      reset()
      prev = null
      continue
    }
    if (code === eoi) break
    let entry: number[]
    if (dict[code]) entry = dict[code]
    else if (prev) entry = [...prev, prev[0]]
    else throw new Error(`bad code ${code}`)
    out.push(...entry)
    if (prev) {
      dict.push([...prev, entry[0]])
      if (dict.length === 1 << size && size < 12) size++
    }
    prev = entry
  }
  return out
}

describe('GIF encoder', () => {
  it('round-trips LZW for small, repetitive and long random inputs', () => {
    let seed = 42
    const rand = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 252
    const cases = [
      Uint8Array.from([7]),
      Uint8Array.from([1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 1, 1]),
      Uint8Array.from({ length: 50000 }, () => rand()),
      Uint8Array.from({ length: 80000 }, (_, i) => (i % 97 < 40 ? 3 : i % 251)),
    ]
    for (const c of cases) expect(lzwDecode(lzwEncode(c, 8), 8, c.length)).toEqual(Array.from(c))
  })

  it('writes a valid GIF89a container', () => {
    const w = 4
    const h = 3
    const rgba = new Uint8ClampedArray(w * h * 4).fill(255)
    const indices = quantize(rgba, w, h)
    const gif = encodeGif([
      { width: w, height: h, indices, delayCs: 50 },
      { width: w, height: h, indices, delayCs: 50 },
    ])
    expect(String.fromCharCode(...gif.subarray(0, 6))).toBe('GIF89a')
    expect(gif[6] | (gif[7] << 8)).toBe(w)
    expect(gif[8] | (gif[9] << 8)).toBe(h)
    expect(gif[gif.length - 1]).toBe(0x3b)
    expect(new TextDecoder().decode(gif)).toContain('NETSCAPE2.0')
  })

  it('quantizes to the color cube', () => {
    const pal = buildPalette()
    const rgba = Uint8ClampedArray.from([255, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255, 255])
    const idx = quantize(rgba, 3, 1)
    const color = (i: number) => Array.from(pal.subarray(idx[i] * 3, idx[i] * 3 + 3))
    expect(color(0)).toEqual([255, 0, 0])
    expect(color(1)).toEqual([0, 0, 0])
    expect(color(2)).toEqual([255, 255, 255])
  })
})
