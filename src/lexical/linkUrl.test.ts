import { describe, expect, it } from 'vitest'

import { isSafeLinkUrl } from './linkUrl'

describe('isSafeLinkUrl', () => {
  it.each([
    'https://example.org',
    'http://example.org/path?q=1#x',
    'HTTPS://EXAMPLE.ORG',
    'https://ar.wikipedia.org/wiki/%D9%83%D9%8A%D9%85%D9%8A%D8%A7%D8%A1',
    'mailto:editor@example.org',
    '/مقالة/الكيمياء',
    '#section-2',
  ])('accepts %s', (url) => expect(isSafeLinkUrl(url)).toBe(true))

  it.each([
    'javascript:alert(1)',
    'JavaScript://example.com/%0Aalert(1)',
    ' javascript:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox',
    'file:///C:/Users/a.docx',
    '//evil.example',
    '/\\evil.example',
    'https://',
    'https:/example.org',
    'mailto:',
    'www.example.org',
    '#',
    '',
    'https://exa mple.org',
    undefined,
    42,
  ])('refuses %s', (url) => expect(isSafeLinkUrl(url)).toBe(false))
})
