// US keyboard definitions for CDP Input.dispatchKeyEvent.
export interface KeyDef {
  key: string
  code: string
  keyCode: number
  text?: string
  shiftKey?: string
  location?: number
}

export const MODIFIER_BITS = { alt: 1, ctrl: 2, meta: 4, shift: 8 } as const
export type Modifier = keyof typeof MODIFIER_BITS

const defs: Record<string, KeyDef> = {}

function add(def: KeyDef): void {
  defs[def.key] = def
}

for (let i = 0; i < 26; i++) {
  const lower = String.fromCharCode(97 + i)
  const upper = lower.toUpperCase()
  add({ key: lower, code: `Key${upper}`, keyCode: 65 + i, text: lower, shiftKey: upper })
}
const digitShift = ')!@#$%^&*('
for (let i = 0; i < 10; i++) add({ key: String(i), code: `Digit${i}`, keyCode: 48 + i, text: String(i), shiftKey: digitShift[i] })

const punct: [string, string, number, string][] = [
  [' ', 'Space', 32, ' '],
  ['-', 'Minus', 189, '_'],
  ['=', 'Equal', 187, '+'],
  ['[', 'BracketLeft', 219, '{'],
  [']', 'BracketRight', 221, '}'],
  ['\\', 'Backslash', 220, '|'],
  [';', 'Semicolon', 186, ':'],
  ["'", 'Quote', 222, '"'],
  [',', 'Comma', 188, '<'],
  ['.', 'Period', 190, '>'],
  ['/', 'Slash', 191, '?'],
  ['`', 'Backquote', 192, '~'],
]
for (const [key, code, keyCode, shifted] of punct) add({ key, code, keyCode, text: key, shiftKey: shifted })

const named: [string, string, number, string?][] = [
  ['Enter', 'Enter', 13, '\r'],
  ['Tab', 'Tab', 9],
  ['Backspace', 'Backspace', 8],
  ['Escape', 'Escape', 27],
  ['Delete', 'Delete', 46],
  ['Insert', 'Insert', 45],
  ['Home', 'Home', 36],
  ['End', 'End', 35],
  ['PageUp', 'PageUp', 33],
  ['PageDown', 'PageDown', 34],
  ['ArrowLeft', 'ArrowLeft', 37],
  ['ArrowUp', 'ArrowUp', 38],
  ['ArrowRight', 'ArrowRight', 39],
  ['ArrowDown', 'ArrowDown', 40],
  ['Shift', 'ShiftLeft', 16],
  ['Control', 'ControlLeft', 17],
  ['Alt', 'AltLeft', 18],
  ['Meta', 'MetaLeft', 91],
  ['CapsLock', 'CapsLock', 20],
  ['ContextMenu', 'ContextMenu', 93],
]
for (const [key, code, keyCode, text] of named) add({ key, code, keyCode, text })
for (let i = 1; i <= 12; i++) add({ key: `F${i}`, code: `F${i}`, keyCode: 111 + i })

// Shifted characters map back to their base key with shift held.
const shiftedToBase: Record<string, string> = {}
for (const d of Object.values(defs)) if (d.shiftKey && d.shiftKey !== d.key) shiftedToBase[d.shiftKey] = d.key

const ALIASES: Record<string, string> = {
  return: 'Enter',
  enter: 'Enter',
  esc: 'Escape',
  escape: 'Escape',
  tab: 'Tab',
  backspace: 'Backspace',
  delete: 'Delete',
  del: 'Delete',
  insert: 'Insert',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  page_up: 'PageUp',
  pagedown: 'PageDown',
  page_down: 'PageDown',
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
  arrowup: 'ArrowUp',
  arrowdown: 'ArrowDown',
  arrowleft: 'ArrowLeft',
  arrowright: 'ArrowRight',
  space: ' ',
  spacebar: ' ',
  plus: '=',
  minus: '-',
  capslock: 'CapsLock',
  contextmenu: 'ContextMenu',
}

const MODIFIER_ALIASES: Record<string, Modifier> = {
  ctrl: 'ctrl',
  control: 'ctrl',
  shift: 'shift',
  alt: 'alt',
  option: 'alt',
  opt: 'alt',
  meta: 'meta',
  cmd: 'meta',
  command: 'meta',
  super: 'meta',
  win: 'meta',
  windows: 'meta',
}

export interface Chord {
  modifiers: Modifier[]
  key: KeyDef
  /** Shift required to produce the character (for example "!" or "A"). */
  impliedShift: boolean
}

export function modifierMask(mods: Modifier[]): number {
  return mods.reduce((m, k) => m | MODIFIER_BITS[k], 0)
}

export function parseModifiers(spec: string | undefined): Modifier[] {
  if (!spec) return []
  return spec
    .split('+')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean)
    .map((p) => {
      const m = MODIFIER_ALIASES[p]
      if (!m) throw new Error(`Unknown modifier "${p}". Use ctrl, shift, alt or cmd.`)
      return m
    })
}

/** Looks up a single key name or character. */
export function keyDef(name: string): { def: KeyDef; shift: boolean } | undefined {
  if (defs[name]) return { def: defs[name], shift: false }
  if (shiftedToBase[name]) return { def: defs[shiftedToBase[name]], shift: true }
  const alias = ALIASES[name.toLowerCase()]
  if (alias) return { def: defs[alias], shift: false }
  if (/^f([1-9]|1[0-2])$/i.test(name)) return { def: defs[name.toUpperCase()], shift: false }
  if (name.length === 1 && defs[name.toLowerCase()]) return { def: defs[name.toLowerCase()], shift: name !== name.toLowerCase() }
  return undefined
}

/** Parses "ctrl+shift+t" or "Enter" into a chord. */
export function parseChord(spec: string): Chord {
  const parts = spec === '+' ? ['+'] : spec.split('+').filter((p, i, arr) => p !== '' || (i === arr.length - 1 && arr.length > 1))
  const keyName = parts.length > 1 && parts[parts.length - 1] === '' ? '+' : parts[parts.length - 1]
  const mods = parts.slice(0, -1).map((p) => {
    const m = MODIFIER_ALIASES[p.trim().toLowerCase()]
    if (!m) throw new Error(`Unknown modifier "${p}" in "${spec}"`)
    return m
  })
  const found = keyDef(keyName)
  if (!found) {
    const asModifier = MODIFIER_ALIASES[keyName.toLowerCase()]
    if (asModifier) {
      const name = { ctrl: 'Control', shift: 'Shift', alt: 'Alt', meta: 'Meta' }[asModifier]
      return { modifiers: mods, key: defs[name], impliedShift: false }
    }
    throw new Error(`Unknown key "${keyName}" in "${spec}"`)
  }
  return { modifiers: mods, key: found.def, impliedShift: found.shift }
}

/** Splits a key sequence like "ctrl+a Delete" into chords. */
export function parseKeySequence(text: string): Chord[] {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(parseChord)
}

/** Editing commands Chrome only performs when named explicitly in CDP. */
export function editingCommands(chord: Chord): string[] {
  const primary = chord.modifiers.includes('ctrl') || chord.modifiers.includes('meta')
  if (!primary) return []
  const shift = chord.modifiers.includes('shift')
  switch (chord.key.code) {
    case 'KeyA':
      return ['selectAll']
    case 'KeyC':
      return ['copy']
    case 'KeyX':
      return ['cut']
    case 'KeyV':
      return ['paste']
    case 'KeyZ':
      return [shift ? 'redo' : 'undo']
    case 'KeyY':
      return ['redo']
    default:
      return []
  }
}

/** True for characters typeable with the US keyboard table. */
export function isTypeable(ch: string): boolean {
  return Boolean(defs[ch] && defs[ch].text === ch) || Boolean(shiftedToBase[ch])
}
