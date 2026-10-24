import type { PageText } from './messages'

const CONTENT_SELECTORS = [
  'article',
  'main',
  '[role="main"]',
  '[itemprop="articleBody"]',
  '[class*="articleBody"]',
  '[class*="article-body"]',
  '[class*="post-content"]',
  '[class*="entry-content"]',
  '[class*="content-body"]',
  '#content',
  '.content',
]

export function cleanText(raw: string): string {
  return raw
    .replace(/\r/g, '')
    .replace(/[ \t\u00a0]+\n/g, '\n')
    .replace(/[ \t\u00a0]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function describe(el: Element): string {
  const id = el.id ? `#${el.id}` : ''
  return `<${el.tagName.toLowerCase()}${id}>`
}

/** Picks the main content element: the matching candidate with the most text. */
export function findContentRoot(doc: Document = document): Element {
  const body = doc.body ?? doc.documentElement
  let best: Element | null = null
  let bestLen = 0
  for (const sel of CONTENT_SELECTORS) {
    for (const el of Array.from(doc.querySelectorAll(sel))) {
      const len = ((el as HTMLElement).innerText ?? el.textContent ?? '').trim().length
      if (len > bestLen) {
        best = el
        bestLen = len
      }
    }
  }
  // Ignore tiny matches (for example a short <main> wrapper around a widget).
  if (!best || bestLen < 200) return body
  return best
}

export function getPageText(maxChars: number): PageText {
  const root = findContentRoot()
  const text = cleanText((root as HTMLElement).innerText ?? root.textContent ?? '')
  const truncated = text.length > maxChars
  return {
    title: document.title,
    url: location.href,
    source: describe(root),
    text: truncated ? text.slice(0, maxChars) : text,
    truncated,
    totalChars: text.length,
  }
}
