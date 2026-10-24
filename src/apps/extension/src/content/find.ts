import { generateTree, type TreeNode } from './a11y'

export interface FindCandidate {
  ref: string
  role: string
  name: string
  line: string
  score: number
  interactive: boolean
  /** Viewport CSS center, or null when the element has no box. */
  center: [number, number] | null
}

const STOP = new Set(['the', 'a', 'an', 'to', 'of', 'for', 'on', 'in', 'and', 'or', 'with', 'that', 'this', 'element', 'field', 'thing'])

const ROLE_WORDS: Record<string, string[]> = {
  button: ['button', 'btn', 'submit', 'press'],
  link: ['link', 'anchor', 'url'],
  textbox: ['input', 'textbox', 'text', 'box', 'field', 'search', 'type'],
  searchbox: ['search', 'input', 'box'],
  checkbox: ['checkbox', 'check', 'tick'],
  radio: ['radio', 'option'],
  combobox: ['dropdown', 'select', 'combobox', 'menu', 'picker'],
  listbox: ['list', 'listbox', 'select'],
  heading: ['heading', 'title', 'header'],
  img: ['image', 'picture', 'photo', 'icon', 'logo'],
  tab: ['tab'],
  switch: ['switch', 'toggle'],
  slider: ['slider', 'range'],
  navigation: ['nav', 'navigation', 'menu'],
}

function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .split(/[^a-z0-9@.]+/)
    .filter((t) => t && !STOP.has(t))
}

function score(node: TreeNode, q: string[], phrase: string): number {
  const name = node.name.toLowerCase()
  const line = node.line.toLowerCase()
  let s = 0
  if (phrase && name === phrase) s += 12
  else if (phrase && name.includes(phrase)) s += 6
  for (const t of q) {
    if (name.split(/\s+/).includes(t)) s += 4
    else if (name.includes(t)) s += 2
    else if (line.includes(t)) s += 1
    if (ROLE_WORDS[node.role]?.includes(t)) s += 2
  }
  if (s > 0 && node.interactive) s += 1
  return s
}

/** Keyword search over the page model. A model-backed find can refine this. */
export function findElements(query: string, limit = 20): { total: number; matches: FindCandidate[] } {
  const tree = generateTree({ filter: 'all', depth: 60, maxChars: 2_000_000 })
  const q = tokens(query)
  const phrase = query.trim().toLowerCase()
  const scored = tree.nodes
    .map((n) => ({ n, s: score(n, q, phrase) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
  return {
    total: scored.length,
    matches: scored.slice(0, limit).map(({ n, s }) => {
      const r = n.el.getBoundingClientRect()
      return {
        ref: n.ref,
        role: n.role,
        name: n.name,
        line: n.line.trim(),
        score: s,
        interactive: n.interactive,
        center: r.width || r.height ? [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)] : null,
      }
    }),
  }
}

/** Compact tree for a model-backed find (all nodes, flattened). */
export function treeForModel(maxChars: number): string {
  return generateTree({ filter: 'all', depth: 60, maxChars }).text
}
