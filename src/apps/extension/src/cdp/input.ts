import { sendInput } from './debugger'
import { editingCommands, isTypeable, keyDef, modifierMask, parseKeySequence, type Chord, type KeyDef, type Modifier } from './keys'
import { sleep } from '../background/tabs'

export type MouseButton = 'left' | 'right' | 'middle'

const BUTTON_BITS: Record<MouseButton, number> = { left: 1, right: 2, middle: 4 }

export async function mouseMove(tabId: number, x: number, y: number, modifiers = 0, buttons = 0): Promise<void> {
  await sendInput(tabId, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, modifiers, buttons, button: buttons ? 'left' : 'none' })
}

export async function click(
  tabId: number,
  x: number,
  y: number,
  opts: { button?: MouseButton; clickCount?: number; modifiers?: Modifier[] } = {},
): Promise<void> {
  const button = opts.button ?? 'left'
  const count = opts.clickCount ?? 1
  const modifiers = modifierMask(opts.modifiers ?? [])
  await pressModifiers(tabId, opts.modifiers ?? [], 'down')
  await mouseMove(tabId, x, y, modifiers)
  await sleep(60)
  for (let i = 1; i <= count; i++) {
    await sendInput(tabId, 'Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, buttons: BUTTON_BITS[button], clickCount: i, modifiers })
    await sendInput(tabId, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, buttons: 0, clickCount: i, modifiers })
    if (i < count) await sleep(40)
  }
  await pressModifiers(tabId, opts.modifiers ?? [], 'up')
}

export async function drag(tabId: number, from: [number, number], to: [number, number], modifiers: Modifier[] = []): Promise<void> {
  const mask = modifierMask(modifiers)
  await pressModifiers(tabId, modifiers, 'down')
  await mouseMove(tabId, from[0], from[1], mask)
  await sleep(50)
  await sendInput(tabId, 'Input.dispatchMouseEvent', { type: 'mousePressed', x: from[0], y: from[1], button: 'left', buttons: 1, clickCount: 1, modifiers: mask })
  const steps = 12
  for (let i = 1; i <= steps; i++) {
    const x = from[0] + ((to[0] - from[0]) * i) / steps
    const y = from[1] + ((to[1] - from[1]) * i) / steps
    await mouseMove(tabId, x, y, mask, 1)
    await sleep(16)
  }
  await sleep(50)
  await sendInput(tabId, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x: to[0], y: to[1], button: 'left', buttons: 0, clickCount: 1, modifiers: mask })
  await pressModifiers(tabId, modifiers, 'up')
}

export async function wheel(tabId: number, x: number, y: number, deltaX: number, deltaY: number): Promise<void> {
  await mouseMove(tabId, x, y)
  await sendInput(tabId, 'Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX, deltaY, button: 'none' })
}

const MODIFIER_KEYS: Record<Modifier, KeyDef> = {
  shift: keyDef('Shift')!.def,
  ctrl: keyDef('Control')!.def,
  alt: keyDef('Alt')!.def,
  meta: keyDef('Meta')!.def,
}

async function pressModifiers(tabId: number, mods: Modifier[], dir: 'down' | 'up'): Promise<void> {
  const list = dir === 'down' ? mods : [...mods].reverse()
  let mask = dir === 'down' ? 0 : modifierMask(mods)
  for (const m of list) {
    const def = MODIFIER_KEYS[m]
    if (dir === 'down') mask |= modifierMask([m])
    await sendInput(tabId, 'Input.dispatchKeyEvent', {
      type: dir === 'down' ? 'rawKeyDown' : 'keyUp',
      key: def.key,
      code: def.code,
      windowsVirtualKeyCode: def.keyCode,
      modifiers: mask,
    })
    if (dir === 'up') mask &= ~modifierMask([m])
  }
}

async function keyEvent(tabId: number, def: KeyDef, mask: number, type: 'down' | 'up', text?: string, commands?: string[]): Promise<void> {
  const shifted = (mask & 8) !== 0 && def.shiftKey ? def.shiftKey : def.key
  await sendInput(tabId, 'Input.dispatchKeyEvent', {
    type: type === 'up' ? 'keyUp' : text ? 'keyDown' : 'rawKeyDown',
    key: shifted,
    code: def.code,
    windowsVirtualKeyCode: def.keyCode,
    modifiers: mask,
    ...(type === 'down' && text ? { text, unmodifiedText: text } : {}),
    ...(type === 'down' && commands?.length ? { commands } : {}),
    ...(def.location ? { location: def.location } : {}),
  })
}

export async function pressChord(tabId: number, chord: Chord): Promise<void> {
  const mods = [...chord.modifiers]
  if (chord.impliedShift && !mods.includes('shift')) mods.push('shift')
  const mask = modifierMask(mods)
  // Ctrl/Alt/Meta combinations do not insert text.
  const producesText = !mods.some((m) => m === 'ctrl' || m === 'alt' || m === 'meta')
  let text: string | undefined
  if (producesText && chord.key.text) text = mods.includes('shift') && chord.key.shiftKey ? chord.key.shiftKey : chord.key.text
  await pressModifiers(tabId, mods, 'down')
  await keyEvent(tabId, chord.key, mask, 'down', text, editingCommands({ ...chord, modifiers: mods }))
  await keyEvent(tabId, chord.key, mask, 'up')
  await pressModifiers(tabId, mods, 'up')
}

export async function pressKeys(tabId: number, sequence: string, repeat = 1): Promise<number> {
  const chords = parseKeySequence(sequence)
  for (let r = 0; r < repeat; r++) {
    for (const chord of chords) {
      await pressChord(tabId, chord)
      await sleep(15)
    }
  }
  return chords.length * repeat
}

/** Types text with real key events; falls back to insertText for other characters. */
export async function typeText(tabId: number, text: string): Promise<void> {
  if (text.length > 400) {
    await sendInput(tabId, 'Input.insertText', { text })
    return
  }
  for (const ch of text) {
    if (ch === '\n' || ch === '\r') {
      await pressChord(tabId, { modifiers: [], key: keyDef('Enter')!.def, impliedShift: false })
    } else if (ch === '\t') {
      await pressChord(tabId, { modifiers: [], key: keyDef('Tab')!.def, impliedShift: false })
    } else if (isTypeable(ch)) {
      const found = keyDef(ch)!
      const mask = found.shift ? 8 : 0
      if (found.shift) await pressModifiers(tabId, ['shift'], 'down')
      await keyEvent(tabId, found.def, mask, 'down', ch)
      await keyEvent(tabId, found.def, mask, 'up')
      if (found.shift) await pressModifiers(tabId, ['shift'], 'up')
    } else {
      await sendInput(tabId, 'Input.insertText', { text: ch })
    }
  }
}
