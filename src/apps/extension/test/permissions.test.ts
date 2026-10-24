import { describe, expect, it } from 'vitest'
import { domainMatches, inList, normalizeDomain } from '../src/permissions/store'
import { computerPermission } from '../src/tools/computer'

describe('domain matching', () => {
  it('normalizes hosts', () => {
    expect(normalizeDomain('WWW.Example.COM.')).toBe('example.com')
  })

  it('matches exact domains and wildcards', () => {
    expect(domainMatches('example.com', 'www.example.com')).toBe(true)
    expect(domainMatches('example.com', 'shop.example.com')).toBe(false)
    expect(domainMatches('*.example.com', 'shop.example.com')).toBe(true)
    expect(domainMatches('*.example.com', 'example.com')).toBe(true)
    expect(domainMatches('*.example.com', 'badexample.com')).toBe(false)
    expect(inList(['a.com', '*.b.com'], 'x.b.com')).toBe(true)
    expect(inList([], 'a.com')).toBe(false)
  })
})

describe('computer action permissions', () => {
  it('maps actions to permission kinds', () => {
    expect(computerPermission('screenshot')).toBe('read')
    expect(computerPermission('scroll')).toBe('read')
    expect(computerPermission('left_click')).toBe('click')
    expect(computerPermission('left_click_drag')).toBe('click')
    expect(computerPermission('type')).toBe('type')
    expect(computerPermission('key')).toBe('type')
    expect(computerPermission('wait')).toBe('none')
  })
})
