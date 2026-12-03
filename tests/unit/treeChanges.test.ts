import { describe, expect, it } from 'vitest'

import {
  compareVersions,
  diffFields,
  NODE_CARD_FIELDS,
  nodeUpdateType,
  RELEASE_VERSION,
} from '@/tree/changes'

describe('release numbers (§13.2)', () => {
  it('accepts major.minor only', () => {
    for (const v of ['0.1', '0.2', '1.0', '0.10']) expect(RELEASE_VERSION.test(v)).toBe(true)
    for (const v of ['1', 'v0.2', '0.2.1', '0,2', ' 0.2'])
      expect(RELEASE_VERSION.test(v)).toBe(false)
  })

  it('orders numerically, so 0.10 follows 0.9', () => {
    const sorted = ['1.0', '0.10', '0.2', '0.9', '0.1'].sort(compareVersions)
    expect(sorted).toEqual(['0.1', '0.2', '0.9', '0.10', '1.0'])
    expect(compareVersions('0.3', '0.3')).toBe(0)
  })
})

describe('diffFields', () => {
  it('records every card field on creation and ignores derived ones', () => {
    const diff = diffFields(
      null,
      { nameAr: 'علوم التمريض', level: 'L2', path: '/1/2/', label: 'x', definition: '' },
      NODE_CARD_FIELDS,
    )
    expect(diff).toEqual({
      nameAr: { from: null, to: 'علوم التمريض' },
      level: { from: null, to: 'L2' },
    })
  })

  it('compares relations by id and array rows by their text', () => {
    const before = {
      parent: { id: 3, code: 'MAK-HEA' },
      synonymsAr: [{ id: 'a', name: 'التمريض', key: 'التمريض' }],
    }
    const same = { parent: 3, synonymsAr: [{ id: 'b', name: 'التمريض', key: 'التمريض' }] }
    expect(diffFields<Record<string, unknown>>(before, same, NODE_CARD_FIELDS)).toEqual({})

    const changed = { parent: 4, synonymsAr: [{ id: 'b', name: 'التمريض' }, { name: 'الرعاية' }] }
    expect(diffFields<Record<string, unknown>>(before, changed, NODE_CARD_FIELDS)).toEqual({
      parent: { from: 3, to: 4 },
      synonymsAr: { from: ['التمريض'], to: ['التمريض', 'الرعاية'] },
    })
  })
})

describe('nodeUpdateType', () => {
  const change = (to: unknown) => ({ from: 'x', to })
  it('names the most significant change', () => {
    expect(nodeUpdateType({ parent: change(4), status: change('approved') })).toBe('moved')
    expect(nodeUpdateType({ status: change('archived'), definition: change('y') })).toBe('archived')
    expect(nodeUpdateType({ status: change('approved') })).toBe('statusChanged')
    expect(nodeUpdateType({ definition: change('y') })).toBe('updated')
  })
})
