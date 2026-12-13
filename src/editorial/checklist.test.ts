import { describe, expect, it } from 'vitest'

import {
  ATTESTED_ITEMS,
  AUTO_ITEMS,
  autoChecks,
  CHECKLIST_ITEMS,
  type ChecklistFacts,
  mediaComplete,
  methodOf,
  missingItems,
  unattested,
} from './checklist'

const image = { status: 'approved', alt: 'وصف', credit: 'المصور', license: 'cc-by' }

const facts = (over: Partial<ChecklistFacts> = {}): ChecklistFacts => ({
  level: true,
  dossier: true,
  code: true,
  standard: { minReferences: 3, tierRule: 'one' },
  tiers: ['1', '2', '3'],
  reviewMet: true,
  excepted: false,
  disclosures: { coi: 'none', aiUse: 'none' },
  media: [image],
  unpublishedLinks: 0,
  relations: { broader: 1, narrower: 0, related: 0, total: 1 },
  minRelations: null,
  missingMetadata: [],
  ...over,
})

const allAttested = Object.fromEntries(ATTESTED_ITEMS.map((i) => [i, true]))
const failing = (f: ChecklistFacts) =>
  autoChecks(f)
    .filter((r) => !r.ok)
    .map((r) => r.item)

describe('the quality checklist (Doc 2 Appendix A)', () => {
  it('has table 13’s sixteen items, each checked by the server, the editor, or both', () => {
    expect(CHECKLIST_ITEMS).toHaveLength(16)
    for (const item of CHECKLIST_ITEMS.filter((i) => i !== 'signature')) {
      expect([...AUTO_ITEMS, ...ATTESTED_ITEMS]).toContain(item)
    }
    expect(methodOf('links')).toBe('both')
    expect(methodOf('minReferences')).toBe('auto')
    expect(methodOf('originality')).toBe('attested')
    expect(methodOf('signature')).toBe('signed')
    expect(methodOf('disclosures')).toBe('auto')
  })

  it('needs both disclosure questions answered, with what each answer requires', () => {
    const gaps = (disclosures: ChecklistFacts['disclosures']) =>
      autoChecks(facts({ disclosures })).find((r) => r.item === 'disclosures')
    expect(gaps(null)).toMatchObject({ ok: false, missing: ['coi', 'aiUse'] })
    expect(gaps({ coi: 'declared', aiUse: 'substantial' })).toMatchObject({
      ok: false,
      missing: ['coiStatement', 'aiDetails', 'aiStatement'],
    })
    expect(
      gaps({ coi: 'declared', coiStatement: 'منحة', aiUse: 'assisted', aiTools: 'x' }),
    ).toMatchObject({
      ok: false,
      missing: ['aiDetails'],
    })
    expect(
      gaps({ coi: 'none', aiUse: 'assisted', aiTools: 'مترجم آلي', aiPurpose: 'مسودة أولى' }),
    ).toMatchObject({ ok: true, missing: [] })
  })

  it('passes a complete article', () => {
    expect(failing(facts())).toEqual([])
    expect(missingItems(autoChecks(facts()), allAttested, true)).toEqual([])
  })

  it('checks the level’s minimum references and tier rule', () => {
    const few = autoChecks(facts({ tiers: ['1', '2'] })).find((r) => r.item === 'minReferences')
    expect(few).toMatchObject({ ok: false, count: 2, min: 3, countOk: false, tiersOk: true })
    const tiers = autoChecks(facts({ tiers: ['2', '2', '3'] })).find(
      (r) => r.item === 'minReferences',
    )
    expect(tiers).toMatchObject({ ok: false, countOk: true, tiersOk: false })
    // No level, no minimum to meet.
    expect(failing(facts({ level: false, standard: null }))).toEqual(['level', 'minReferences'])
    // Item 1 also needs a primary dossier approved for production (P2-27).
    expect(failing(facts({ dossier: false }))).toEqual(['level'])
  })

  it('needs every image approved, described, credited and licensed', () => {
    expect(mediaComplete(image)).toBe(true)
    for (const bad of [
      { ...image, status: 'pending' },
      { ...image, alt: ' ' },
      { ...image, credit: null },
      { ...image, license: '' },
      null,
    ]) {
      expect(mediaComplete(bad)).toBe(false)
    }
    const media = autoChecks(facts({ media: [image, { ...image, alt: '' }, null] })).find(
      (r) => r.item === 'media',
    )
    expect(media).toMatchObject({ ok: false, incomplete: 2 })
  })

  it('accepts the Super Admin’s review exception, and says so', () => {
    const review = autoChecks(facts({ reviewMet: false, excepted: true })).find(
      (r) => r.item === 'review',
    )
    expect(review).toMatchObject({ ok: true, excepted: true })
    expect(failing(facts({ reviewMet: false }))).toEqual(['review'])
  })

  it('flags links to unpublished articles and missing metadata', () => {
    expect(failing(facts({ unpublishedLinks: 1, missingMetadata: ['summary'] }))).toEqual([
      'links',
      'metadata',
    ])
  })

  it('lists what a publication lacks in table order: failures, attestations, signature', () => {
    const { links: _, ...noLinks } = allAttested
    expect(
      missingItems(autoChecks(facts({ tiers: [] })), { ...noLinks, originality: false }, false),
    ).toEqual(['minReferences', 'originality', 'links', 'signature'])
    expect(unattested({ definition: true })).toHaveLength(ATTESTED_ITEMS.length - 1)
    expect(unattested(null)).toEqual([...ATTESTED_ITEMS])
  })

  it('needs an upper or lower article, and the minimum links when set (item 13, P2-24)', () => {
    const counts = (broader: number, narrower: number, related: number) => ({
      broader,
      narrower,
      related,
      total: broader + narrower + related,
    })
    expect(failing(facts({ relations: counts(0, 0, 3) }))).toEqual(['links'])
    expect(failing(facts({ relations: counts(0, 1, 0) }))).toEqual([])
    expect(failing(facts({ relations: counts(1, 0, 0), minRelations: 3 }))).toEqual(['links'])
    expect(failing(facts({ relations: counts(1, 0, 2), minRelations: 3 }))).toEqual([])
    const links = autoChecks(facts({ relations: counts(0, 0, 1), minRelations: 2 })).find(
      (r) => r.item === 'links',
    )
    expect(links).toMatchObject({ ok: false, hierarchy: false, relations: 1, minRelations: 2 })
  })
})
