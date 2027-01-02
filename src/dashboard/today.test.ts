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
const nothing = { viewer: 1, queue: null, pending: null, feedback: null, review: null }

describe('todayOf', () => {
  it('is empty when nothing waits', () => {
    expect(todayOf(nothing)).toEqual({ items: [], more: [] })
  })

  it("leaves out a reviewer's own requests, which wait on their editor", () => {
    const pending = { view: 'mine' as const, total: 1, items: [request(1)] }
    expect(todayOf({ ...nothing, pending })).toEqual({ items: [], more: [] })
  })

  it('names the editor a request waits on only to whoever sees them all', () => {
    const of = (view: 'all' | 'assigned') =>
      todayOf({ ...nothing, pending: { view, total: 1, items: [request(1)] } }).items[0]
    expect(of('all')).toMatchObject({ kind: 'revision', from: 'المراجع', editor: 'المحرر' })
    expect(of('assigned')).toMatchObject({ editor: null })
  })

  it('names who has a reader’s message, unless it is the viewer', () => {
    const message = (assignee: { id: number; name: string } | null) =>
      todayOf({
        ...nothing,
        feedback: {
          total: 1,
          items: [
            {
              id: 5,
              kind: 'correction',
              status: 'new',
              article: 'مقالة',
              assignee,
              receivedAt: '2027-01-01',
            },
          ],
        },
      }).items[0]
    expect(message({ id: 2, name: 'المحرر' })).toMatchObject({ assignee: 'المحرر' })
    expect(message({ id: 1, name: 'أنا' })).toMatchObject({ assignee: null })
    expect(message(null)).toMatchObject({ assignee: null })
  })

  it('keeps a place for every kind, says what was left out, and reviews only once late', () => {
    const review = {
      overdue: 1,
      dueSoon: 1,
      undated: 0,
      items: [
        { ...article, reviewDueAt: '2026-12-01', late: true },
        { ...article, id: 10, reviewDueAt: '2027-01-20', late: false },
      ],
    }
    expect(todayOf({ ...nothing, review })).toMatchObject({ items: [{ id: 9 }], more: [] })
    const pending = {
      view: 'assigned' as const,
      total: 20,
      items: [1, 2, 3, 4, 5, 6, 7, 8].map(request),
    }
    const today = todayOf({ ...nothing, pending, review })
    expect(today.items).toHaveLength(TODAY_LIMIT)
    expect(today.items.at(-1)).toMatchObject({ kind: 'overdue', id: 9 })
    expect(today.more).toEqual([{ kind: 'revision', total: 20 }])
  })
})
