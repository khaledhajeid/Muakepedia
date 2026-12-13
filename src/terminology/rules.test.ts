import { describe, expect, it } from 'vitest'

import {
  canMoveConcept,
  conceptGaps,
  preferredSlot,
  substantiveChange,
  termErrors,
  termSourcesOf,
  verifiableDefinition,
  withEquivalents,
} from './rules'

describe('term base rules (P2-26)', () => {
  it('moves concepts draft → active → retired, never back to draft, merged and split final', () => {
    expect(canMoveConcept('draft', 'active')).toBe(true)
    expect(canMoveConcept('active', 'draft')).toBe(false)
    expect(canMoveConcept('active', 'merged')).toBe(true)
    expect(canMoveConcept('deprecated', 'active')).toBe(true)
    expect(canMoveConcept('merged', 'active')).toBe(false)
    expect(canMoveConcept('split', 'split')).toBe(true)
  })

  it('publishes a concept with a sourced (or team) definition, a field and a preferred term', () => {
    expect(conceptGaps({ preferredArabic: false })).toEqual([
      'definition',
      'definitionSource',
      'field',
      'preferredTerm',
    ])
    expect(
      conceptGaps({ definition: 'تعريف', teamAuthored: true, field: 1, preferredArabic: true }),
    ).toEqual([])
    expect(verifiableDefinition({ definition: 'تعريف', teamAuthored: true })).toBe(false)
    expect(verifiableDefinition({ definition: 'تعريف', definitionSource: 3 })).toBe(true)
  })

  it('keeps one preferred term per form and language', () => {
    expect(preferredSlot('arabic', 'en')).toBe('arabic:ar')
    expect(preferredSlot('original', 'en')).not.toBe(preferredSlot('original', 'fr'))
  })

  it('applies the rules of accuracy', () => {
    const base = { text: 'خوارزمية', form: 'arabic' as const, sources: 0 }
    expect(termErrors({ ...base, status: 'proposed' })).toEqual([])
    expect(termErrors({ ...base, text: 'algorithm', status: 'proposed' })).toContain('arabicText')
    expect(
      termErrors({ text: 'algorithm', form: 'original', sources: 0, status: 'proposed' }),
    ).toEqual(['lang'])
    expect(termErrors({ ...base, status: 'proposed', coiner: 'فلان' })).toEqual(['coinerSource'])
    expect(termErrors({ ...base, status: 'proposed', novelty: { claimed: true } })).toEqual([
      'noveltySense',
      'noveltyDatabases',
      'noveltyQueries',
      'noveltySearchedAt',
    ])
    expect(termErrors({ ...base, status: 'verifying' })).toEqual(['verifyingSource'])
    expect(termErrors({ ...base, status: 'disputed', sources: 1 })).toEqual([
      'disputedSources',
      'disputeNote',
    ])
    expect(termErrors({ ...base, status: 'documented', usage: 'proposed' })).toEqual([
      'documentedSource',
      'documentedProposed',
    ])
  })

  it('withdraws a check when what was checked changes, not when the usage does', () => {
    const term = { text: 'خوارزمية', form: 'arabic', lang: null, concept: 1, sources: [2, 3] }
    expect(substantiveChange(term, { ...term, sources: [3, 2] })).toBe(false)
    expect(substantiveChange(term, { ...term, text: 'الخوارزمية' })).toBe(true)
    expect(substantiveChange(term, { ...term, sources: [2] })).toBe(true)
  })

  it('adds a reference per Arabic equivalent at level D only', () => {
    expect(withEquivalents('D', { minReferences: 1 }, 3).minReferences).toBe(4)
    expect(withEquivalents('C', { minReferences: 3 }, 3).minReferences).toBe(3)
  })

  it('counts terms with a source', () => {
    expect(termSourcesOf([{ sources: [1] }, { sources: [] }, {}])).toEqual({ met: 1, of: 3 })
  })
})
