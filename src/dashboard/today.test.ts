import { describe, expect, it } from 'vitest'

import { TODAY_LIMIT, todayOf } from './today'

const article = { id: 9, code: 'MAA-000009', titleAr: 'مقالة', updatedAt: '2027-01-01' }
const request = (id: number) => ({
  id,
  article,
  submitter: { id: 1, name: 'المراجع' },
  editor: { id: 2, name: 'المحرر' },
  submittedAt: '2027-01-01',
})
const nothing = { queue: null, pending: null, feedback: null, review: null }

describe('todayOf', () => {
  it('is empty when nothing waits', () => {
    expect(todayOf(nothing)).toEqual({ total: 0, items: [] })
  })

  it("leaves out a reviewer's own requests, which wait on their editor", () => {
    const pending = { view: 'mine' as const, total: 1, items: [request(1)] }
    expect(todayOf({ ...nothing, pending })).toEqual({ total: 0, items: [] })
  })

  it('names the editor a request waits on only to whoever sees them all', () => {
    const of = (view: 'all' | 'assigned') =>
      todayOf({ ...nothing, pending: { view, total: 1, items: [request(1)] } }).items[0]
    expect(of('all')).toMatchObject({ kind: 'revision', from: 'المراجع', editor: 'المحرر' })
    expect(of('assigned')).toMatchObject({ editor: null })
  })

  it('counts everything, lists the first few, and reviews only once late', () => {
    const review = {
      overdue: 1,
      dueSoon: 1,
      undated: 0,
      items: [
        { ...article, reviewDueAt: '2026-12-01', late: true },
        { ...article, id: 10, reviewDueAt: '2027-01-20', late: false },
      ],
    }
    expect(todayOf({ ...nothing, review })).toMatchObject({ total: 1, items: [{ id: 9 }] })
    const pending = {
      view: 'assigned' as const,
      total: 20,
      items: [1, 2, 3, 4, 5, 6, 7, 8].map(request),
    }
    const today = todayOf({ ...nothing, pending, review })
    expect(today.total).toBe(21)
    expect(today.items).toHaveLength(TODAY_LIMIT)
  })
})
