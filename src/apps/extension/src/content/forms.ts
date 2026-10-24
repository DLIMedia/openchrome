import { resolveRef } from './refs'
import { describeElement } from './elements'

function fail(message: string, code = 'invalid_args'): never {
  throw Object.assign(new Error(message), { code })
}

// Use the prototype setters so frameworks that track values on the element
// instance (React) notice the change when the input event fires.
function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  if (setter) setter.call(el, value)
  else el.value = value
}

function fire(el: Element): void {
  el.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

function truthy(value: unknown): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  return ['true', '1', 'yes', 'on', 'checked'].includes(String(value).trim().toLowerCase())
}

function pickOptions(select: HTMLSelectElement, value: unknown): HTMLOptionElement[] {
  const wanted = Array.isArray(value) ? value.map(String) : [String(value)]
  const opts = Array.from(select.options)
  const found: HTMLOptionElement[] = []
  for (const w of wanted) {
    const lw = w.trim().toLowerCase()
    const match =
      opts.find((o) => o.value === w) ??
      opts.find((o) => o.text.trim() === w.trim()) ??
      opts.find((o) => o.text.trim().toLowerCase() === lw || o.value.toLowerCase() === lw) ??
      opts.find((o) => o.text.trim().toLowerCase().includes(lw))
    if (!match) fail(`No option matching "${w}". Options: ${opts.map((o) => `"${o.text.trim()}"${o.value !== o.text.trim() ? ` (value "${o.value}")` : ''}`).join(', ')}`)
    found.push(match)
  }
  return found
}

/** Sets a form control's value and fires input/change events. Returns a summary. */
export function setFormValue(ref: string, value: unknown): string {
  const el = resolveRef(ref)
  const label = describeElement(el)
  if ((el as HTMLInputElement).disabled) fail(`${label} is disabled.`)

  ;(el as HTMLElement).scrollIntoView?.({ block: 'center', behavior: 'instant' as ScrollBehavior })
  ;(el as HTMLElement).focus?.({ preventScroll: true })

  if (el instanceof HTMLSelectElement) {
    const chosen = pickOptions(el, value)
    if (el.multiple) {
      for (const o of Array.from(el.options)) o.selected = chosen.includes(o)
    } else {
      setNativeValue(el, chosen[0].value)
    }
    fire(el)
    return `Set ${label} to ${chosen.map((o) => `"${o.text.trim()}"`).join(', ')}`
  }

  if (el instanceof HTMLInputElement) {
    const type = el.type.toLowerCase()
    if (type === 'checkbox' || type === 'radio') {
      const want = type === 'radio' ? true : truthy(value)
      if (el.checked !== want) el.click()
      if (el.checked !== want) fail(`${label} did not change state (the page may prevent it).`, 'script_error')
      return `${want ? 'Checked' : 'Unchecked'} ${label}`
    }
    if (type === 'file') fail(`${label} is a file input; use file_upload or upload_image instead.`)
    if (['submit', 'button', 'reset', 'image'].includes(type)) fail(`${label} is a button; click it with computer instead.`)
    if (el.readOnly) fail(`${label} is read-only.`)
    setNativeValue(el, String(value))
    fire(el)
    if (type !== 'password' && el.value !== String(value)) {
      return `Set ${label}, but the field now contains "${el.value}" (the browser normalized or rejected "${String(value)}")`
    }
    return `Set ${label} to ${type === 'password' ? '••••' : `"${String(value)}"`}`
  }

  if (el instanceof HTMLTextAreaElement) {
    if (el.readOnly) fail(`${label} is read-only.`)
    setNativeValue(el, String(value))
    fire(el)
    return `Set ${label} to "${String(value).slice(0, 80)}"`
  }

  const h = el as HTMLElement
  if (h.isContentEditable) {
    h.focus()
    const sel = window.getSelection()
    const range = document.createRange()
    range.selectNodeContents(h)
    sel?.removeAllRanges()
    sel?.addRange(range)
    if (!document.execCommand('insertText', false, String(value))) {
      h.textContent = String(value)
      fire(h)
    }
    return `Set ${label} to "${String(value).slice(0, 80)}"`
  }

  const role = el.getAttribute('role')
  if (role === 'checkbox' || role === 'switch') {
    const want = truthy(value)
    if ((el.getAttribute('aria-checked') === 'true') !== want) h.click()
    return `${want ? 'Checked' : 'Unchecked'} ${label}`
  }
  if (role === 'slider' || role === 'spinbutton') {
    fail(`${label} is a custom ${role}; use computer with keyboard keys (for example ArrowRight) or drag to change it.`)
  }
  fail(`${label} is not a form field. Use computer to click or type instead.`)
}
