import { describeElement } from './elements'
import { sensitiveTarget } from './sensitive'
import { refFor } from './refs'

// Records the user's own actions on the page for workflow recording.

export interface RecordedEvent {
  kind: 'click' | 'input' | 'submit' | 'key'
  target: string
  value?: string
  key?: string
  url: string
  at: number
}

let active = false

function send(e: Omit<RecordedEvent, 'url' | 'at'>): void {
  const event: RecordedEvent = { ...e, url: location.href, at: Date.now() }
  void chrome.runtime.sendMessage({ type: 'workflow_event', event }).catch(() => undefined)
}

function clickable(el: Element | null): Element | null {
  return el?.closest('a[href], button, input, select, textarea, label, summary, [role=button], [role=link], [role=tab], [role=menuitem], [role=option], [role=checkbox], [role=radio], [role=switch], [onclick], [tabindex]') ?? el
}

function maskedValue(el: Element): string {
  const s = sensitiveTarget(refFor(el))
  const input = el as HTMLInputElement
  if (s.sensitive) return `(${s.kind ?? 'sensitive value'} hidden)`
  if (input.type === 'checkbox' || input.type === 'radio') return input.checked ? 'checked' : 'unchecked'
  if (el instanceof HTMLSelectElement) return Array.from(el.selectedOptions).map((o) => o.text.trim()).join(', ')
  if ((el as HTMLElement).isContentEditable) return ((el as HTMLElement).innerText ?? '').slice(0, 200)
  return String(input.value ?? '').slice(0, 200)
}

const onClick = (e: MouseEvent) => {
  const el = clickable(e.target as Element)
  if (!el || el.matches('input:not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]), textarea, select')) return
  send({ kind: 'click', target: describeElement(el) })
}

const onChange = (e: Event) => {
  const el = e.target as Element
  if (!el || !(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return
  if (el instanceof HTMLInputElement && el.type === 'file') return send({ kind: 'input', target: describeElement(el), value: '(files chosen by the user)' })
  send({ kind: 'input', target: describeElement(el), value: maskedValue(el) })
}

const onSubmit = (e: Event) => send({ kind: 'submit', target: describeElement(e.target as Element) })

const onKey = (e: KeyboardEvent) => {
  if (e.key === 'Enter' || e.key === 'Escape') send({ kind: 'key', key: e.key, target: describeElement(e.target as Element) })
}

export function startRecording(): void {
  if (active) return
  active = true
  document.addEventListener('click', onClick, true)
  document.addEventListener('change', onChange, true)
  document.addEventListener('submit', onSubmit, true)
  document.addEventListener('keydown', onKey, true)
}

export function stopRecording(): void {
  if (!active) return
  active = false
  document.removeEventListener('click', onClick, true)
  document.removeEventListener('change', onChange, true)
  document.removeEventListener('submit', onSubmit, true)
  document.removeEventListener('keydown', onKey, true)
}
