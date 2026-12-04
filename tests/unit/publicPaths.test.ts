import { describe, expect, it } from 'vitest'

import { decodeSegment, normalizePath, publicPaths } from '@/lib/publicPaths'

describe('normalizePath', () => {
  it('decodes, composes and drops a trailing slash', () => {
    const encoded = encodeURI('/مقالة/الخلية/')
    expect(normalizePath(encoded)).toBe('/مقالة/الخلية')
    expect(normalizePath('  /old/page  ')).toBe('/old/page')
    expect(normalizePath('/')).toBe('/')
    // Decomposed and composed forms of the same letters are one path.
    expect(normalizePath('/café')).toBe('/café')
  })

  it.each([
    ['relative', 'old/page'],
    ['protocol-relative', '//evil.example/x'],
    ['absolute URL', 'https://evil.example/x'],
    ['backslash', '/\\evil.example'],
    ['query', '/old?x=1'],
    ['fragment', '/old#top'],
    ['whitespace', '/old page'],
    ['encoded slash pair', '/%2Fevil.example'],
    ['dot segment', '/a/../admin'],
    ['empty segment', '/a//b'],
    ['admin', '/admin/collections'],
    ['api', '/api/users'],
    ['next assets', '/_next/static/x.js'],
    ['bad escape', '/%E0%A4%A'],
    ['control character', '/a%00b'],
  ])('refuses a %s', (_, input) => {
    expect(normalizePath(input)).toBeNull()
  })
})

describe('public paths', () => {
  it('builds decoded addresses', () => {
    expect(publicPaths.article('الخلية')).toBe('/مقالة/الخلية')
    expect(publicPaths.articleCode('MAA-000001')).toBe('/a/MAA-000001')
    expect(publicPaths.node('MAK-NUR')).toBe('/التصنيف/MAK-NUR')
    expect(decodeSegment(encodeURIComponent('الخلية'))).toBe('الخلية')
    expect(decodeSegment('%E0%A4%A')).toBeNull()
  })
})
