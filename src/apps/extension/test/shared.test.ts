import { describe, expect, it } from 'vitest'
import { validate } from '../src/shared/validate'
import { toolSchemas } from '../src/shared/schemas'
import { hostnameOf, isRestrictedUrl, normalizeUrl } from '../src/background/tabs'
import { cleanText, findContentRoot } from '../src/content/pageText'

describe('validate', () => {
  const schema = toolSchemas.navigate.inputSchema

  it('accepts valid args', () => {
    expect(validate(schema, { url: 'https://example.com', tabId: 3 })).toEqual([])
  })

  it('reports missing, mistyped and unknown args', () => {
    expect(validate(schema, {})).toEqual(['args.url is required'])
    expect(validate(schema, { url: 1 })).toEqual(['args.url must be string'])
    expect(validate(schema, { url: 'x', tabId: 1.5 })).toEqual(['args.tabId must be integer'])
    expect(validate(schema, { url: 'x', bogus: true })).toEqual(['args.bogus is not a recognized argument'])
  })

  it('checks enums, ranges and arrays', () => {
    const s = {
      type: 'object',
      properties: {
        mode: { enum: ['a', 'b'] },
        n: { type: 'integer', minimum: 1, maximum: 5 },
        xy: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
      },
    }
    expect(validate(s, { mode: 'c' })[0]).toMatch(/must be one of/)
    expect(validate(s, { n: 9 })).toEqual(['args.n must be <= 5'])
    expect(validate(s, { xy: [1] })).toEqual(['args.xy needs at least 2 items'])
    expect(validate(s, { xy: [1, 'a'] })).toEqual(['args.xy[1] must be number'])
  })
})

describe('schemas', () => {
  it('loads every tool schema from the repo schemas directory', () => {
    for (const name of ['tabs_context', 'tabs_create', 'navigate', 'get_page_text']) {
      expect(toolSchemas[name]?.name).toBe(name)
    }
  })
})

describe('url helpers', () => {
  it('normalizes URLs', () => {
    expect(normalizeUrl('example.com')).toBe('https://example.com')
    expect(normalizeUrl('localhost:8700/x')).toBe('http://localhost:8700/x')
    expect(normalizeUrl('http://a.b')).toBe('http://a.b')
  })

  it('detects restricted pages', () => {
    expect(isRestrictedUrl('chrome://settings')).toBe(true)
    expect(isRestrictedUrl('https://chromewebstore.google.com/detail/x')).toBe(true)
    expect(isRestrictedUrl('https://chrome.google.com/webstore/x')).toBe(true)
    expect(isRestrictedUrl('about:blank')).toBe(true)
    expect(isRestrictedUrl('https://example.com')).toBe(false)
    expect(isRestrictedUrl(undefined)).toBe(true)
  })

  it('extracts hostnames', () => {
    expect(hostnameOf('https://a.example.com/x')).toBe('a.example.com')
    expect(hostnameOf('nonsense')).toBe('')
  })
})

describe('page text', () => {
  it('cleans whitespace', () => {
    expect(cleanText('  a  b \n\n\n\nc\t \n')).toBe('a b\n\nc')
  })

  it('prefers the main content element', () => {
    document.body.innerHTML = `<nav>${'menu '.repeat(20)}</nav><article id="story">${'word '.repeat(100)}</article>`
    expect(findContentRoot().id).toBe('story')
    document.body.innerHTML = `<main>tiny</main><p>${'text '.repeat(10)}</p>`
    expect(findContentRoot().tagName).toBe('BODY')
  })
})
