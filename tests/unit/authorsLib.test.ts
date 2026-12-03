import { describe, expect, it } from 'vitest'

import { normalizeOrcid, orcidUrl } from '@/lib/orcid'
import { toSlug, uniqueSlug } from '@/lib/slug'

describe('toSlug', () => {
  it('joins Arabic words with hyphens and drops diacritics, tatweel and punctuation', () => {
    expect(toSlug('د. مُحمّـد بن علي')).toBe('د-محمد-بن-علي')
    expect(toSlug('  التضاد البيوكيميائي  ')).toBe('التضاد-البيوكيميائي')
    expect(toSlug('«الذكاء الاصطناعي» (2024)')).toBe('الذكاء-الاصطناعي-2024')
  })

  it('keeps the spelling (no alef or ta marbuta folding) and lower-cases Latin', () => {
    expect(toSlug('أحمد إبراهيم فاطمة')).toBe('أحمد-إبراهيم-فاطمة')
    expect(toSlug('Jane O’Neil')).toBe('jane-o-neil')
  })

  it('returns an empty slug for text without letters or digits', () => {
    expect(toSlug(' — ؟ ')).toBe('')
  })

  it('numbers a taken slug', async () => {
    const taken = new Set(['علي', 'علي-2'])
    await expect(uniqueSlug('علي', async (s) => taken.has(s))).resolves.toBe('علي-3')
    await expect(uniqueSlug('سارة', async (s) => taken.has(s))).resolves.toBe('سارة')
  })
})

describe('normalizeOrcid', () => {
  it('accepts the bare iD, its URL, or the digits without hyphens', () => {
    for (const input of [
      '0000-0002-1825-0097',
      'https://orcid.org/0000-0002-1825-0097',
      'orcid.org/0000000218250097',
    ]) {
      expect(normalizeOrcid(input)).toBe('0000-0002-1825-0097')
    }
    expect(normalizeOrcid('0000-0002-9079-593x')).toBe('0000-0002-9079-593X')
    expect(orcidUrl('0000-0002-1825-0097')).toBe('https://orcid.org/0000-0002-1825-0097')
  })

  it('rejects a wrong check character or shape', () => {
    for (const bad of ['0000-0002-1825-0098', '0000-0002-1825', 'abcd-0002-1825-0097', ''])
      expect(normalizeOrcid(bad)).toBeNull()
  })
})
