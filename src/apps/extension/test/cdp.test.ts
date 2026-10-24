import { describe, expect, it } from 'vitest'
import { editingCommands, isTypeable, keyDef, modifierMask, parseChord, parseKeySequence, parseModifiers } from '../src/cdp/keys'
import { computeScale, MAX_EDGE, MAX_PIXELS } from '../src/cdp/screenshot'

describe('key parsing', () => {
  it('parses named keys, aliases and characters', () => {
    expect(parseChord('Enter').key.code).toBe('Enter')
    expect(parseChord('return').key.code).toBe('Enter')
    expect(parseChord('esc').key.code).toBe('Escape')
    expect(parseChord('PageDown').key.keyCode).toBe(34)
    expect(parseChord('F5').key.keyCode).toBe(116)
    expect(parseChord('a').key.code).toBe('KeyA')
  })

  it('parses chords with modifier aliases', () => {
    const c = parseChord('cmd+shift+t')
    expect(c.modifiers).toEqual(['meta', 'shift'])
    expect(c.key.code).toBe('KeyT')
    expect(parseChord('Control+Alt+Delete').modifiers).toEqual(['ctrl', 'alt'])
  })

  it('handles shifted characters and the plus key', () => {
    expect(parseChord('!')).toMatchObject({ impliedShift: true, key: { code: 'Digit1' } })
    expect(parseChord('A')).toMatchObject({ impliedShift: true, key: { code: 'KeyA' } })
    expect(parseChord('ctrl++')).toMatchObject({ modifiers: ['ctrl'], impliedShift: true, key: { code: 'Equal' } })
  })

  it('splits sequences and rejects unknown keys', () => {
    expect(parseKeySequence('ctrl+a Backspace').map((c) => c.key.code)).toEqual(['KeyA', 'Backspace'])
    expect(() => parseChord('hyper+q')).toThrow(/Unknown modifier "hyper"/)
    expect(() => parseChord('Blorp')).toThrow(/Unknown key "Blorp"/)
  })

  it('computes modifier masks and editing commands', () => {
    expect(modifierMask(['alt', 'ctrl', 'meta', 'shift'])).toBe(15)
    expect(parseModifiers('ctrl+shift')).toEqual(['ctrl', 'shift'])
    expect(editingCommands(parseChord('ctrl+a'))).toEqual(['selectAll'])
    expect(editingCommands(parseChord('cmd+shift+z'))).toEqual(['redo'])
    expect(editingCommands(parseChord('a'))).toEqual([])
  })

  it('knows typeable characters', () => {
    expect(isTypeable('a')).toBe(true)
    expect(isTypeable('?')).toBe(true)
    expect(isTypeable('é')).toBe(false)
    expect(keyDef('Space')?.def.key).toBe(' ')
  })
})

describe('screenshot scaling', () => {
  it('keeps common viewports at CSS size', () => {
    expect(computeScale(1280, 800)).toEqual({ width: 1280, height: 800, factor: 1 })
  })

  it('downscales large viewports within the edge and pixel budgets', () => {
    for (const [w, h] of [
      [1920, 1080],
      [2560, 1440],
      [3840, 2160],
      [1000, 4000],
    ]) {
      const s = computeScale(w, h)
      expect(Math.max(s.width, s.height)).toBeLessThanOrEqual(MAX_EDGE)
      expect(s.width * s.height).toBeLessThanOrEqual(MAX_PIXELS)
      expect(s.factor).toBeCloseTo(w / s.width, 6)
      expect(s.width / s.height).toBeCloseTo(w / h, 1)
    }
  })
})
