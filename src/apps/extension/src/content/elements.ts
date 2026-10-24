import { resolveRef } from './refs'
import { accessibleName, roleOf } from './a11y'

export interface ElementPoint {
  x: number
  y: number
  /** Element bounds in viewport CSS pixels. */
  rect: { x: number; y: number; width: number; height: number }
  description: string
  /** Set when another element is on top of the target's center point. */
  coveredBy?: string
  inViewport: boolean
}

export function describeElement(el: Element): string {
  const role = roleOf(el) || el.tagName.toLowerCase()
  const name = accessibleName(el, role)
  return name ? `${role} "${name}"` : role
}

/** Offset of a (same-origin) frame's viewport within the top-level viewport. */
function frameOffset(el: Element): { x: number; y: number } {
  let x = 0
  let y = 0
  let win: Window | null = el.ownerDocument.defaultView
  while (win && win !== window.top && win.frameElement) {
    const r = win.frameElement.getBoundingClientRect()
    const style = getComputedStyle(win.frameElement)
    x += r.left + parseFloat(style.borderLeftWidth || '0') + parseFloat(style.paddingLeft || '0')
    y += r.top + parseFloat(style.borderTopWidth || '0') + parseFloat(style.paddingTop || '0')
    win = win.parent
  }
  return { x, y }
}

function fullyVisible(r: DOMRect, win: Window): boolean {
  return r.top >= 0 && r.left >= 0 && r.bottom <= win.innerHeight && r.right <= win.innerWidth
}

/** Scrolls an element into view (if needed) and returns its center point. */
export function elementPoint(ref: string, scroll = true): ElementPoint {
  const el = resolveRef(ref)
  const win = el.ownerDocument.defaultView ?? window
  let r = el.getBoundingClientRect()
  if (scroll && !fullyVisible(r, win)) {
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' as ScrollBehavior })
    r = el.getBoundingClientRect()
  }
  const off = frameOffset(el)
  const x = off.x + r.left + r.width / 2
  const y = off.y + r.top + r.height / 2
  let coveredBy: string | undefined
  const localX = r.left + r.width / 2
  const localY = r.top + r.height / 2
  const hit = el.ownerDocument.elementFromPoint(localX, localY)
  if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) {
    // Labels forward clicks to their control, which is fine.
    const forwards = hit.closest('label') && (hit.closest('label') as HTMLLabelElement).control === el
    if (!forwards) coveredBy = describeElement(hit)
  }
  return {
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
    rect: { x: Math.round(off.x + r.left), y: Math.round(off.y + r.top), width: Math.round(r.width), height: Math.round(r.height) },
    description: describeElement(el),
    coveredBy,
    inViewport: x >= 0 && y >= 0 && x <= window.innerWidth && y <= window.innerHeight,
  }
}

export function scrollToRef(ref: string): ElementPoint {
  const el = resolveRef(ref)
  el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' as ScrollBehavior })
  return elementPoint(ref, false)
}

/** Describes the element at a viewport point (used in action results). */
export function elementAt(x: number, y: number): string | undefined {
  const el = document.elementFromPoint(x, y)
  return el ? describeElement(el) : undefined
}

export interface FileSpec {
  name: string
  type: string
  data: string
}

function toFile(f: FileSpec): File {
  const bin = atob(f.data)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new File([bytes], f.name, { type: f.type })
}

/** Puts files into a file input, as if the user picked them. */
export function setInputFiles(ref: string, files: FileSpec[]): string {
  const el = resolveRef(ref)
  if (!(el instanceof HTMLInputElement) || el.type !== 'file') {
    throw Object.assign(new Error(`${ref} is ${describeElement(el)}, not a file input.`), { code: 'invalid_args' })
  }
  const dt = new DataTransfer()
  for (const f of files) dt.items.add(toFile(f))
  el.files = dt.files
  el.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  return describeElement(el)
}

/** Drops files onto whatever element is at the viewport point. */
export function dropFiles(x: number, y: number, files: FileSpec[]): string {
  const target = document.elementFromPoint(x, y)
  if (!target) throw Object.assign(new Error(`No element at (${x}, ${y}).`), { code: 'element_not_found' })
  const dt = new DataTransfer()
  for (const f of files) dt.items.add(toFile(f))
  const init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, dataTransfer: dt }
  target.dispatchEvent(new DragEvent('dragenter', init))
  target.dispatchEvent(new DragEvent('dragover', init))
  target.dispatchEvent(new DragEvent('drop', init))
  return describeElement(target)
}
