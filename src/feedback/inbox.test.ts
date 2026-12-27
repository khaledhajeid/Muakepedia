import { describe, expect, it } from 'vitest'

import { appendNotes, COMPLAINT_OUTCOME, missingToClose } from './inbox'

describe('missingToClose', () => {
  it('needs an outcome and a reply', () => {
    expect(missingToClose({ kind: 'suggestion' })).toEqual(['outcome', 'reply'])
    expect(missingToClose({ kind: 'correction', outcome: 'accepted', reply: '  ' })).toEqual([
      'reply',
    ])
    expect(missingToClose({ kind: 'correction', outcome: 'accepted', reply: 'صُحّح.' })).toEqual([])
  })

  it('needs who complained and the reasoning for a complaint, and why if not independent', () => {
    const base = { kind: 'complaint', outcome: 'declined', reply: 'الرد' }
    expect(missingToClose(base)).toEqual(['complainant', 'rationale'])
    expect(
      missingToClose({ ...base, complainant: 'reader', rationale: 'السبب', independent: false }),
    ).toEqual(['independenceNote'])
    expect(
      missingToClose({ ...base, complainant: 'reader', rationale: 'السبب', independent: true }),
    ).toEqual([])
  })

  it('maps outcomes to the decision log’s words', () => {
    expect(COMPLAINT_OUTCOME).toEqual({
      accepted: 'upheld',
      partly: 'partlyUpheld',
      declined: 'rejected',
    })
  })
})

describe('appendNotes', () => {
  const now = new Date('2026-12-27T10:00:00.000Z')
  const before = [{ id: 'a', text: 'الأولى', by: 1, at: '2026-12-01T00:00:00.000Z' }]

  it('keeps earlier notes as they were and signs the new ones', () => {
    expect(
      appendNotes(
        before,
        [
          { id: 'a', text: 'مغيّرة' },
          { id: 'b', text: ' الثانية ', by: 9 },
        ],
        2,
        now,
      ),
    ).toEqual([...before, { text: 'الثانية', by: 2, at: now.toISOString() }])
  })

  it('restores a dropped note and ignores empty ones', () => {
    expect(appendNotes(before, [{ text: '   ' }], 2, now)).toEqual(before)
    expect(appendNotes(null, undefined, 2, now)).toEqual([])
  })
})
