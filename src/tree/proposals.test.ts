import { describe, expect, it } from 'vitest'

import {
  canMove,
  missingFields,
  partiesOf,
  proposalCategory,
  stepStates,
  type Actor,
} from './proposals'

const card = {
  kind: 'create' as const,
  nameAr: 'علم الفيروسات',
  nameEn: 'Virology',
  level: 'L4' as const,
  definition: 'تعريف',
  scope: 'نطاق',
  proposedCode: 'MAK-VIR',
  parent: 7,
  parentRelationType: 'genusSpecies',
  sources: [{ citation: 'مصدر' }],
  justification: 'مسوّغ',
  expectedMaterial: 'مقالات',
}

describe('proposalCategory (methodology Table 19)', () => {
  it('creating or archiving L1–L3 is major, L4–L5 minor', () => {
    for (const level of ['L1', 'L2', 'L3'] as const) {
      expect(proposalCategory({ kind: 'create', level })).toBe('major')
      expect(proposalCategory({ kind: 'archive', level })).toBe('major')
    }
    for (const level of ['L4', 'L5'] as const) {
      expect(proposalCategory({ kind: 'create', level })).toBe('minor')
      expect(proposalCategory({ kind: 'archive', level })).toBe('minor')
    }
  })

  it('moves, merges and changes outside nodes and links are major at every level', () => {
    for (const kind of ['move', 'merge', 'other'] as const) {
      expect(proposalCategory({ kind, level: 'L5' })).toBe('major')
    }
  })

  it('a link is minor; an unknown level counts as major', () => {
    expect(proposalCategory({ kind: 'link', level: 'L1' })).toBe('minor')
    expect(proposalCategory({ kind: 'create' })).toBe('major')
  })

  it('an L4/L5 update is minor unless it changes the scope', () => {
    expect(proposalCategory({ kind: 'update', level: 'L5', definition: 'أدق' })).toBe('minor')
    expect(proposalCategory({ kind: 'update', level: 'L5', synonymsAr: [{ name: 'س' }] })).toBe(
      'minor',
    )
    expect(proposalCategory({ kind: 'update', level: 'L5', scope: 'أوسع' })).toBe('major')
    expect(proposalCategory({ kind: 'update', level: 'L4', excludes: [{ item: 'x' }] })).toBe(
      'major',
    )
    expect(proposalCategory({ kind: 'update', level: 'L2', definition: 'أدق' })).toBe('major')
  })
})

describe('missingFields (step 2)', () => {
  it('a new node needs the whole card; inclusions, exclusions and relations may be empty', () => {
    expect(missingFields(card)).toEqual([])
    expect(missingFields({ ...card, definition: ' ', sources: [] })).toEqual([
      'definition',
      'sources',
    ])
  })

  it('a domain (L1) has no parent to propose', () => {
    expect(missingFields({ ...card, level: 'L1', parent: null, parentRelationType: null })).toEqual(
      [],
    )
    expect(missingFields({ ...card, parent: null })).toEqual(['parent'])
  })

  it('a change needs its node, what it changes, and why', () => {
    expect(missingFields({ kind: 'move' })).toEqual([
      'justification',
      'target',
      'parent',
      'parentRelationType',
    ])
    expect(missingFields({ kind: 'update', target: 3, justification: 'ل' })).toEqual(['definition'])
    expect(missingFields({ kind: 'update', target: 3, justification: 'ل', scope: 'ن' })).toEqual([])
    expect(missingFields({ kind: 'merge', target: 3, justification: 'ل' })).toEqual(['mergeInto'])
    expect(missingFields({ kind: 'link', target: 3, justification: 'ل' })).toEqual(['relations'])
    expect(missingFields({ kind: 'other', justification: 'ل' })).toEqual([])
    expect(missingFields({})).toEqual(['kind', 'justification'])
  })
})

describe('partiesOf and canMove (Table 18)', () => {
  const engineer: Actor = { id: 2, superAdmin: false, knowledgeEngineer: true }
  const lead: Actor = { id: 1, superAdmin: true, knowledgeEngineer: false }
  const editor: Actor = { id: 3, superAdmin: false, knowledgeEngineer: false }

  it('the knowledge engineer screens and decides minor proposals, not major ones', () => {
    expect(partiesOf(engineer, 3, 'minor')).toEqual(['screener', 'decider', 'implementer'])
    expect(partiesOf(engineer, 3, 'major')).toEqual(['screener'])
    expect(partiesOf(lead, 3, 'major')).toEqual(['screener', 'decider', 'implementer'])
  })

  it('nobody but leadership screens or decides their own proposal', () => {
    expect(partiesOf(engineer, 2, 'minor')).toEqual(['submitter', 'implementer'])
    expect(partiesOf(lead, 1, 'major')).toEqual(['submitter', 'screener', 'decider', 'implementer'])
    expect(partiesOf(editor, 3, 'minor')).toEqual(['submitter'])
    expect(partiesOf(editor, 9, 'minor')).toEqual([])
  })

  it('each party moves only its own steps', () => {
    expect(canMove(['submitter'], 'returned', 'submitted')).toBe(true)
    expect(canMove(['submitter'], 'submitted', 'screened')).toBe(false)
    expect(canMove(['submitter'], 'approved', 'withdrawn')).toBe(false)
    expect(canMove(['screener'], 'submitted', 'screened')).toBe(true)
    expect(canMove(['screener'], 'screened', 'approved')).toBe(false)
    expect(canMove(['decider'], 'screened', 'rejected')).toBe(true)
    expect(canMove(['decider'], 'submitted', 'approved')).toBe(false)
    expect(canMove(['implementer'], 'approved', 'implemented')).toBe(true)
    expect(canMove(['decider', 'implementer'], 'implemented', 'approved')).toBe(false)
  })
})

describe('stepStates', () => {
  it('follows a request through the six steps', () => {
    expect(stepStates('submitted', false)).toEqual([
      'done',
      'current',
      'waiting',
      'waiting',
      'waiting',
      'waiting',
    ])
    expect(stepStates('screened', true).slice(0, 4)).toEqual(['done', 'done', 'done', 'current'])
    expect(stepStates('implemented', false)).toEqual([
      'done',
      'done',
      'skipped',
      'done',
      'done',
      'done',
    ])
    expect(stepStates('rejected', true)[4]).toBe('skipped')
    expect(stepStates('withdrawn', false)[1]).toBe('stopped')
  })
})
