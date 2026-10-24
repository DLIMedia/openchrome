import { resolveRef } from './refs'
import { describeElement } from './elements'
import type { SensitiveInfo } from './messages'

const AUTOCOMPLETE = /\b(cc-number|cc-csc|cc-exp(-month|-year)?|cc-name|current-password|new-password|one-time-code)\b/i
const NAMES = /(card.?number|credit.?card|\bcvv\b|\bcvc\b|security.?code|\bssn\b|social.?security|\biban\b|routing.?number|account.?number|\bpin\b|passcode|password)/i

function hint(el: Element): string {
  const parts = [el.getAttribute('name'), el.id, el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.getAttribute('autocomplete')]
  const labels = (el as HTMLInputElement).labels
  if (labels) for (const l of Array.from(labels)) parts.push(l.textContent)
  return parts.filter(Boolean).join(' ')
}

/** Reports whether typing into an element would enter sensitive data. */
export function sensitiveTarget(ref?: string): SensitiveInfo {
  let el: Element | null = ref ? resolveRef(ref) : document.activeElement
  while (el && (el as HTMLIFrameElement).contentDocument?.activeElement && el.tagName === 'IFRAME') {
    el = (el as HTMLIFrameElement).contentDocument!.activeElement
  }
  if (!el || el === document.body) return { sensitive: false }
  const label = describeElement(el)
  const input = el as HTMLInputElement
  if (input.tagName === 'INPUT' && input.type === 'password') return { sensitive: true, kind: 'password', label }
  const ac = el.getAttribute('autocomplete') ?? ''
  if (AUTOCOMPLETE.test(ac)) return { sensitive: true, kind: ac.includes('cc') ? 'payment card' : 'password', label }
  const h = hint(el)
  const m = NAMES.exec(h)
  if (m) return { sensitive: true, kind: m[0].toLowerCase(), label }
  return { sensitive: false, label }
}
