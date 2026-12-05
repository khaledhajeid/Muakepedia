import { describe, expect, it } from 'vitest'

import { changedFields } from '@/audit/plugin'

const stored = new Set([
  'title',
  'author',
  'tags',
  'body',
  'hash',
  'updatedAt',
  'resetPasswordToken',
])

describe('changedFields', () => {
  it('names the fields whose values differ', () => {
    expect(changedFields({ title: 'a', tags: ['x'] }, { title: 'b', tags: ['x'] }, stored)).toEqual(
      ['title'],
    )
  })

  it('treats a populated relationship as its id', () => {
    const populated = { id: 7, createdAt: '2026-01-01', name: 'n' }
    expect(changedFields({ author: 7 }, { author: populated }, stored)).toEqual([])
    expect(changedFields({ author: 7 }, { author: { ...populated, id: 8 } }, stored)).toEqual([
      'author',
    ])
  })

  it('never names secrets or timestamps, nor fields the reader could not see', () => {
    expect(
      changedFields(
        { hash: 'old', updatedAt: '1', resetPasswordToken: null, body: 'hidden' },
        { hash: 'new', updatedAt: '2', resetPasswordToken: 'abc' },
        stored,
      ),
    ).toEqual([])
  })

  it('treats missing and null alike', () => {
    expect(changedFields({}, { title: null }, stored)).toEqual([])
  })
})
