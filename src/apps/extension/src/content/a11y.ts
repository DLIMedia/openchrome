import { refFor, resolveRef } from './refs'

// Accessibility-tree style page model for read_page and find. It is a
// pragmatic approximation of the browser's accessibility tree computed from
// the DOM: ARIA roles, accessible names, states, and persistent refs.

export type Filter = 'all' | 'interactive'

export interface TreeOptions {
  filter: Filter
  depth: number
  maxChars: number
  refId?: string
}

export interface TreeNode {
  el: Element
  ref: string
  role: string
  name: string
  depth: number
  line: string
  interactive: boolean
}

const INTERACTIVE_ROLES = new Set([
  'button',
  'link',
  'textbox',
  'searchbox',
  'checkbox',
  'radio',
  'combobox',
  'listbox',
  'option',
  'slider',
  'spinbutton',
  'switch',
  'tab',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'treeitem',
  'gridcell',
  'clickable',
])

// Roles that get their name from their text content.
const NAME_FROM_CONTENT = new Set([
  'button',
  'link',
  'heading',
  'tab',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'treeitem',
  'cell',
  'gridcell',
  'columnheader',
  'rowheader',
  'checkbox',
  'radio',
  'switch',
  'tooltip',
  'clickable',
  'legend',
  'caption',
  'status',
])

// Elements whose whole text is shown as one line (when they hold no controls).
const TEXT_BLOCK_ROLES: Record<string, string> = {
  P: 'paragraph',
  LI: 'listitem',
  TD: 'cell',
  TH: 'columnheader',
  DT: 'term',
  DD: 'definition',
  BLOCKQUOTE: 'blockquote',
  PRE: 'code',
  FIGCAPTION: 'caption',
  CAPTION: 'caption',
  LEGEND: 'legend',
  LABEL: 'label',
}

const STRUCTURAL_ROLES = new Set([
  'navigation',
  'main',
  'banner',
  'contentinfo',
  'complementary',
  'region',
  'form',
  'search',
  'article',
  'dialog',
  'alertdialog',
  'alert',
  'list',
  'table',
  'grid',
  'row',
  'rowgroup',
  'tablist',
  'tabpanel',
  'menu',
  'menubar',
  'tree',
  'group',
  'radiogroup',
  'toolbar',
  'heading',
  'img',
  'iframe',
  'progressbar',
  'meter',
  'status',
  'log',
  'figure',
  'separator',
  'tooltip',
  'video',
  'audio',
])

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'META', 'LINK', 'BR', 'WBR'])

function collapse(s: string | null | undefined, max = 150): string {
  const t = (s ?? '').replace(/\s+/g, ' ').trim()
  return t.length > max ? t.slice(0, max - 1) + '…' : t
}

function textOf(el: Element): string {
  const h = el as HTMLElement
  return typeof h.innerText === 'string' ? h.innerText : (el.textContent ?? '')
}

export function implicitRole(el: Element): string {
  const tag = el.tagName
  switch (tag) {
    case 'A':
    case 'AREA':
      return el.hasAttribute('href') ? 'link' : ''
    case 'BUTTON':
      return 'button'
    case 'SUMMARY':
      return 'button'
    case 'INPUT': {
      const type = ((el as HTMLInputElement).type || 'text').toLowerCase()
      switch (type) {
        case 'checkbox':
          return 'checkbox'
        case 'radio':
          return 'radio'
        case 'range':
          return 'slider'
        case 'number':
          return 'spinbutton'
        case 'search':
          return el.hasAttribute('list') ? 'combobox' : 'searchbox'
        case 'submit':
        case 'button':
        case 'reset':
        case 'image':
        case 'file':
        case 'color':
          return 'button'
        case 'hidden':
          return ''
        default:
          return el.hasAttribute('list') ? 'combobox' : 'textbox'
      }
    }
    case 'TEXTAREA':
      return 'textbox'
    case 'SELECT': {
      const s = el as HTMLSelectElement
      return s.multiple || s.size > 1 ? 'listbox' : 'combobox'
    }
    case 'OPTION':
      return 'option'
    case 'OPTGROUP':
      return 'group'
    case 'IMG':
      return el.getAttribute('alt') === '' ? '' : 'img'
    case 'SVG':
    case 'svg':
      return el.querySelector(':scope > title') || el.getAttribute('aria-label') ? 'img' : ''
    case 'CANVAS':
      return 'img'
    case 'H1':
    case 'H2':
    case 'H3':
    case 'H4':
    case 'H5':
    case 'H6':
      return 'heading'
    case 'NAV':
      return 'navigation'
    case 'MAIN':
      return 'main'
    case 'HEADER':
      return el.closest('article, aside, main, nav, section') ? '' : 'banner'
    case 'FOOTER':
      return el.closest('article, aside, main, nav, section') ? '' : 'contentinfo'
    case 'ASIDE':
      return 'complementary'
    case 'FORM':
      return 'form'
    case 'SECTION':
      return el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby') ? 'region' : ''
    case 'ARTICLE':
      return 'article'
    case 'UL':
    case 'OL':
    case 'MENU':
      return 'list'
    case 'TABLE':
      return 'table'
    case 'TR':
      return 'row'
    case 'DIALOG':
      return 'dialog'
    case 'DETAILS':
      return 'group'
    case 'FIELDSET':
      return 'group'
    case 'FIGURE':
      return 'figure'
    case 'HR':
      return 'separator'
    case 'PROGRESS':
      return 'progressbar'
    case 'METER':
      return 'meter'
    case 'OUTPUT':
      return 'status'
    case 'IFRAME':
    case 'FRAME':
      return 'iframe'
    case 'VIDEO':
      return 'video'
    case 'AUDIO':
      return 'audio'
    default:
      return TEXT_BLOCK_ROLES[tag] ?? ''
  }
}

export function roleOf(el: Element): string {
  const explicit = el.getAttribute('role')?.trim().split(/\s+/)[0]
  if (explicit && explicit !== 'presentation' && explicit !== 'none') return explicit
  if (explicit === 'presentation' || explicit === 'none') return ''
  if ((el as HTMLElement).isContentEditable && el.getAttribute('contenteditable') !== null) return 'textbox'
  return implicitRole(el)
}

function labelledByText(el: Element): string {
  const ids = el.getAttribute('aria-labelledby')
  if (!ids) return ''
  const root = el.getRootNode() as Document | ShadowRoot
  return ids
    .split(/\s+/)
    .map((id) => {
      const target = root.getElementById?.(id) ?? document.getElementById(id)
      return target ? textOf(target) : ''
    })
    .join(' ')
}

export function accessibleName(el: Element, role = roleOf(el)): string {
  const byLabelledBy = collapse(labelledByText(el))
  if (byLabelledBy) return byLabelledBy
  const aria = collapse(el.getAttribute('aria-label'))
  if (aria) return aria

  const tag = el.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'METER' || tag === 'PROGRESS' || tag === 'OUTPUT') {
    const input = el as HTMLInputElement
    const type = (input.type || '').toLowerCase()
    if (tag === 'INPUT' && (type === 'submit' || type === 'button' || type === 'reset')) {
      return collapse(input.value) || (type === 'submit' ? 'Submit' : type === 'reset' ? 'Reset' : '')
    }
    if (tag === 'INPUT' && type === 'image') return collapse(input.alt) || collapse(input.value) || 'Submit'
    const labels = Array.from(input.labels ?? [])
    if (labels.length) {
      const text = labels.map((l) => labelText(l, el)).join(' ')
      if (collapse(text)) return collapse(text)
    }
    const placeholder = collapse(el.getAttribute('placeholder'))
    if (placeholder) return placeholder
    const title = collapse(el.getAttribute('title'))
    if (title) return title
    return ''
  }
  if (tag === 'IMG' || tag === 'AREA') return collapse(el.getAttribute('alt')) || collapse(el.getAttribute('title'))
  if (tag.toLowerCase() === 'svg') return collapse(el.querySelector(':scope > title')?.textContent)
  if (tag === 'FIELDSET') return collapse(el.querySelector(':scope > legend')?.textContent)
  if (tag === 'TABLE') return collapse(el.querySelector(':scope > caption')?.textContent)
  if (tag === 'FIGURE') return collapse(el.querySelector(':scope > figcaption')?.textContent)
  if (tag === 'IFRAME') return collapse(el.getAttribute('title')) || collapse(el.getAttribute('name'))
  if (tag === 'DETAILS') return collapse(el.querySelector(':scope > summary')?.textContent)
  if (tag === 'DIALOG' || role === 'dialog') {
    const heading = el.querySelector('h1, h2, h3, h4, h5, h6')
    if (heading) return collapse(heading.textContent)
  }
  if (NAME_FROM_CONTENT.has(role) || TEXT_BLOCK_ROLES[tag]) {
    const t = collapse(textOf(el), TEXT_BLOCK_ROLES[tag] ? 300 : 150)
    if (t) return t
    const img = el.querySelector('img[alt], svg title, [aria-label]')
    if (img) return collapse(img.getAttribute('alt') ?? img.getAttribute('aria-label') ?? img.textContent)
  }
  return collapse(el.getAttribute('title'))
}

/** Label text without the text of the control it wraps (for example a select's options). */
function labelText(label: HTMLLabelElement, control: Element): string {
  if (!label.contains(control)) return textOf(label)
  const clone = label.cloneNode(true) as HTMLElement
  clone.querySelectorAll('input, select, textarea, button').forEach((n) => n.remove())
  return clone.textContent ?? ''
}

function cssEscape(s: string): string {
  return s.replace(/"/g, '\\"')
}

function isInteractiveRole(role: string): boolean {
  return INTERACTIVE_ROLES.has(role)
}

function states(el: Element, role: string, interactive: boolean): string[] {
  const out: string[] = []
  const h = el as HTMLInputElement
  const tag = el.tagName
  if (tag === 'A' && el.getAttribute('href')) out.push(`href="${cssEscape(collapse(el.getAttribute('href'), 120))}"`)
  if (tag === 'INPUT') {
    const type = (h.type || 'text').toLowerCase()
    out.push(`type="${type}"`)
    if (type === 'checkbox' || type === 'radio') {
      if (h.checked) out.push('checked')
      if (h.indeterminate) out.push('mixed')
    } else if (type === 'password') {
      if (h.value) out.push(`value="${'•'.repeat(Math.min(h.value.length, 12))}"`)
    } else if (type === 'file') {
      const names = Array.from(h.files ?? []).map((f) => f.name)
      out.push(names.length ? `files="${cssEscape(names.join(', '))}"` : 'files=none')
    } else if (!['submit', 'button', 'reset', 'image'].includes(type) && h.value) {
      out.push(`value="${cssEscape(collapse(h.value, 100))}"`)
    }
    if (h.placeholder && accessibleName(el, role) !== collapse(h.placeholder)) out.push(`placeholder="${cssEscape(collapse(h.placeholder, 60))}"`)
    if (type === 'range' || type === 'number') {
      if (h.min) out.push(`min=${h.min}`)
      if (h.max) out.push(`max=${h.max}`)
    }
  } else if (tag === 'TEXTAREA') {
    const t = el as HTMLTextAreaElement
    if (t.value) out.push(`value="${cssEscape(collapse(t.value, 100))}"`)
    if (t.placeholder && accessibleName(el, role) !== collapse(t.placeholder)) out.push(`placeholder="${cssEscape(collapse(t.placeholder, 60))}"`)
  } else if (tag === 'SELECT') {
    const s = el as HTMLSelectElement
    const selected = Array.from(s.selectedOptions).map((o) => collapse(o.text, 60))
    if (selected.length) out.push(`selected="${cssEscape(selected.join(', '))}"`)
    if (s.multiple) out.push('multiple')
  } else if ((el as HTMLElement).isContentEditable && role === 'textbox') {
    const t = collapse(textOf(el), 100)
    if (t) out.push(`value="${cssEscape(t)}"`)
  }
  if (role === 'heading') {
    const level = el.getAttribute('aria-level') ?? (/^H([1-6])$/.exec(tag)?.[1] ?? '')
    if (level) out.push(`level=${level}`)
  }
  const aria = (name: string) => el.getAttribute(name)
  if (aria('aria-checked') && tag !== 'INPUT') out.push(aria('aria-checked') === 'true' ? 'checked' : aria('aria-checked') === 'mixed' ? 'mixed' : 'unchecked')
  if (aria('aria-selected') === 'true' || (tag === 'OPTION' && (el as HTMLOptionElement).selected)) out.push('selected')
  if (aria('aria-pressed')) out.push(aria('aria-pressed') === 'true' ? 'pressed' : 'not-pressed')
  if (aria('aria-expanded')) out.push(aria('aria-expanded') === 'true' ? 'expanded' : 'collapsed')
  else if (tag === 'SUMMARY' && el.parentElement?.tagName === 'DETAILS') out.push((el.parentElement as HTMLDetailsElement).open ? 'expanded' : 'collapsed')
  if (aria('aria-valuenow')) out.push(`value=${aria('aria-valuenow')}${aria('aria-valuemax') ? `/${aria('aria-valuemax')}` : ''}`)
  if (aria('aria-haspopup') && aria('aria-haspopup') !== 'false') out.push('haspopup')
  if (aria('aria-current') && aria('aria-current') !== 'false') out.push('current')
  if (interactive) {
    if ((h as HTMLButtonElement).disabled || aria('aria-disabled') === 'true') out.push('disabled')
    if ((h as HTMLInputElement).readOnly || aria('aria-readonly') === 'true') out.push('readonly')
    if ((h as HTMLInputElement).required || aria('aria-required') === 'true') out.push('required')
    if (aria('aria-invalid') === 'true' || ((h as HTMLInputElement).validity && !(h as HTMLInputElement).validity.valid && (h as HTMLInputElement).value)) out.push('invalid')
  }
  if (tag === 'IFRAME') {
    const src = el.getAttribute('src')
    if (src) out.push(`src="${cssEscape(collapse(src, 120))}"`)
  }
  return out
}

interface WalkState {
  opts: TreeOptions
  lines: string[]
  chars: number
  nodes: TreeNode[]
  overflow: boolean
  viewportW: number
  viewportH: number
}

function styleOf(el: Element): CSSStyleDeclaration | null {
  try {
    return el.ownerDocument.defaultView?.getComputedStyle(el) ?? null
  } catch {
    return null
  }
}

function isHiddenSubtree(el: Element, style: CSSStyleDeclaration | null): boolean {
  if ((el as HTMLElement).hidden && el.tagName !== 'DETAILS') return true
  if (el.getAttribute('aria-hidden') === 'true') return true
  if (el.hasAttribute('inert')) return true
  if (el.tagName === 'DIALOG' && !(el as HTMLDialogElement).open) return true
  if (style && style.display === 'none') return true
  return false
}

function hasInteractiveDescendant(el: Element): boolean {
  return Boolean(el.querySelector('a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=link], [role=checkbox], [role=radio], [role=tab], [role=switch], [role=menuitem], [tabindex]:not([tabindex="-1"]), [contenteditable=""], [contenteditable=true]'))
}

function isOffscreen(el: Element, st: WalkState): boolean {
  if (el.ownerDocument !== document) return false
  const r = el.getBoundingClientRect()
  if (r.width === 0 && r.height === 0) return false
  return r.bottom < 0 || r.right < 0 || r.top > st.viewportH || r.left > st.viewportW
}

function emit(st: WalkState, node: Omit<TreeNode, 'line'>, extras: string[]): void {
  if (st.overflow) return
  const indent = '  '.repeat(node.depth)
  const name = node.name ? ` "${cssEscape(node.name)}"` : ''
  const line = `${indent}${node.role}${name} [${node.ref}]${extras.length ? ' ' + extras.join(' ') : ''}`
  st.chars += line.length + 1
  if (st.chars > st.opts.maxChars) {
    st.overflow = true
    return
  }
  st.lines.push(line)
  st.nodes.push({ ...node, line })
}

function childrenOf(el: Element | ShadowRoot | Document): Element[] {
  const host = el as Element
  if (host.nodeType === Node.ELEMENT_NODE) {
    if (host.tagName === 'SLOT') {
      const assigned = (host as HTMLSlotElement).assignedElements({ flatten: true })
      if (assigned.length) return assigned
    }
    const shadow = host.shadowRoot ?? openShadow(host)
    if (shadow) return Array.from(shadow.children)
  }
  return Array.from(el.children)
}

function openShadow(el: Element): ShadowRoot | null {
  try {
    const dom = (globalThis as any).chrome?.dom
    return dom?.openOrClosedShadowRoot ? (dom.openOrClosedShadowRoot(el) as ShadowRoot | null) : null
  } catch {
    return null
  }
}

function directText(el: Element): string {
  let t = ''
  for (const n of Array.from(el.childNodes)) if (n.nodeType === Node.TEXT_NODE) t += n.textContent ?? ''
  return collapse(t, 300)
}

function walk(el: Element, depth: number, st: WalkState, parentClickable: boolean): void {
  if (st.overflow || SKIP_TAGS.has(el.tagName)) return
  const style = styleOf(el)
  if (isHiddenSubtree(el, style)) return
  const invisible = style?.visibility === 'hidden' || style?.visibility === 'collapse'
  const interactiveOnly = st.opts.filter === 'interactive'

  let role = roleOf(el)
  const tabbable = el.hasAttribute('tabindex') && el.getAttribute('tabindex') !== '-1'
  const pointer = style?.cursor === 'pointer'
  if (!role && !invisible && (tabbable || el.hasAttribute('onclick') || (pointer && !parentClickable))) role = 'clickable'
  const interactive = isInteractiveRole(role)
  const textBlock = Boolean(TEXT_BLOCK_ROLES[el.tagName]) && !el.getAttribute('role')
  const textBlockLeaf = textBlock && !hasInteractiveDescendant(el)

  let shown = false
  if (!invisible && role && depth < st.opts.depth) {
    const structural = STRUCTURAL_ROLES.has(role) || (textBlock && role !== 'label')
    if (interactive || (!interactiveOnly && (structural || role))) {
      const name = accessibleName(el, role)
      // Skip empty structural wrappers in "all" mode to keep output compact.
      const worthShowing = interactive || name || ['main', 'navigation', 'form', 'dialog', 'list', 'table', 'row', 'tablist', 'menu', 'tree', 'iframe', 'img', 'separator', 'progressbar', 'meter'].includes(role)
      // Labels tied to a control only repeat the control's name.
      const redundantLabel = role === 'label' && (!name || Boolean((el as HTMLLabelElement).control))
      if (worthShowing && !redundantLabel) {
        const extras = states(el, role, interactive)
        if (isOffscreen(el, st)) extras.push('(offscreen)')
        emit(st, { el, ref: refFor(el), role, name, depth: interactiveOnly ? 0 : depth, interactive }, extras)
        shown = true
      }
    }
  }
  const childDepth = shown && !interactiveOnly ? depth + 1 : depth

  if (el.tagName === 'SELECT') {
    if (!interactiveOnly || shown) {
      for (const opt of Array.from((el as HTMLSelectElement).options)) {
        const extras = [opt.selected ? 'selected' : '', opt.value !== opt.text ? `value="${cssEscape(opt.value)}"` : '', opt.disabled ? 'disabled' : ''].filter(Boolean)
        emit(st, { el: opt, ref: refFor(opt), role: 'option', name: collapse(opt.text), depth: interactiveOnly ? 1 : childDepth, interactive: true }, extras)
      }
    }
    return
  }
  if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') {
    let doc: Document | null = null
    try {
      doc = (el as HTMLIFrameElement).contentDocument
    } catch {
      doc = null
    }
    if (doc?.body) {
      for (const child of Array.from(doc.body.children)) walk(child, childDepth, st, false)
    } else if (shown && !interactiveOnly) {
      st.lines.push(`${'  '.repeat(childDepth)}(cross-origin frame: content not listed; use a screenshot and coordinates)`)
    }
    return
  }
  // Text blocks and controls named by their content are summarized by their own line.
  if (shown && (textBlockLeaf || (NAME_FROM_CONTENT.has(role) && !hasInteractiveDescendant(el)))) return
  const labelForControl = el.tagName === 'LABEL' && Boolean((el as HTMLLabelElement).control)
  if (!shown && !interactiveOnly && !invisible && !labelForControl && depth < st.opts.depth) {
    const t = directText(el)
    if (t && !textBlock && !['OPTION', 'TITLE'].includes(el.tagName) && role !== 'clickable') {
      st.chars += t.length + 10
      if (st.chars > st.opts.maxChars) st.overflow = true
      else st.lines.push(`${'  '.repeat(depth)}text "${cssEscape(t)}"`)
    } else if (t && textBlock && !shown) {
      st.lines.push(`${'  '.repeat(depth)}text "${cssEscape(t)}"`)
    }
  }
  for (const child of childrenOf(el)) walk(child, childDepth, st, parentClickable || pointer || interactive)
}

export interface TreeResult {
  text: string
  nodes: TreeNode[]
  overflow: boolean
  chars: number
}

export function generateTree(opts: TreeOptions): TreeResult {
  const root = opts.refId ? resolveRef(opts.refId) : document.body ?? document.documentElement
  const st: WalkState = { opts, lines: [], chars: 0, nodes: [], overflow: false, viewportW: window.innerWidth, viewportH: window.innerHeight }
  walk(root, 0, st, false)
  return { text: st.lines.join('\n'), nodes: st.nodes, overflow: st.overflow, chars: st.chars }
}
