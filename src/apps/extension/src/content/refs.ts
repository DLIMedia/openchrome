// Persistent element references (ref_1, ref_2, ...). The same element keeps the
// same ref for the lifetime of the document; refs are held weakly.
const byRef = new Map<string, WeakRef<Element>>()
const byElement = new WeakMap<Element, string>()
let counter = 0

export function refFor(el: Element): string {
  let ref = byElement.get(el)
  if (!ref) {
    ref = `ref_${++counter}`
    byElement.set(el, ref)
    byRef.set(ref, new WeakRef(el))
  }
  return ref
}

export function existingRef(el: Element): string | undefined {
  return byElement.get(el)
}

export class RefError extends Error {
  code = 'element_not_found'
}

export function resolveRef(ref: string): Element {
  const el = byRef.get(ref)?.deref()
  if (!el || !el.isConnected) {
    if (el === undefined) byRef.delete(ref)
    throw new RefError(`Element ${ref} no longer exists on the page (it may have been removed or the page reloaded). Call read_page or find again to get fresh refs.`)
  }
  return el
}

export function resetRefsForTest(): void {
  byRef.clear()
  counter = 0
}
