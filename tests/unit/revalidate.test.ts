import type { CollectionConfig } from 'payload'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const revalidatePath = vi.fn()
// Outside a Next.js request the real revalidatePath throws; a plain function stands in for it.
let outsideNext = false
vi.mock('next/cache', () => ({
  revalidatePath: (...args: unknown[]) => {
    if (outsideNext) throw new Error('Invariant: static generation store missing')
    revalidatePath(...args)
  },
}))

const { changesWhatReadersSee, PRIVATE_COLLECTIONS, revalidateSite, withRevalidation } =
  await import('@/lib/revalidate')

/* On-demand revalidation (P3-20): which saves reach the cache, and how. */

describe('changesWhatReadersSee', () => {
  it('counts a publish, a republish and an unpublish', () => {
    expect(changesWhatReadersSee({ _status: 'published' }, { _status: 'draft' })).toBe(true)
    expect(changesWhatReadersSee({ _status: 'published' }, { _status: 'published' })).toBe(true)
    expect(changesWhatReadersSee({ _status: 'draft' }, { _status: 'published' })).toBe(true)
  })

  it('leaves out draft saves of what readers never saw', () => {
    expect(changesWhatReadersSee({ _status: 'draft' }, { _status: 'draft' })).toBe(false)
    expect(changesWhatReadersSee({ _status: 'draft' }, null)).toBe(false)
  })

  it('counts every change to documents without drafts', () => {
    expect(changesWhatReadersSee({}, {})).toBe(true)
    expect(changesWhatReadersSee({}, null)).toBe(true)
  })
})

describe('revalidation hooks', () => {
  beforeEach(() => revalidatePath.mockReset())

  const hooked = (slug: string) =>
    withRevalidation({ slug, fields: [], hooks: { afterChange: [() => undefined] } })

  const runAfterChange = (config: CollectionConfig, doc: object, previousDoc: object) =>
    config.hooks?.afterChange?.at(-1)?.({ doc, previousDoc } as never)

  it('marks the whole site stale when a public document is published', () => {
    const articles = hooked('articles')
    expect(articles.hooks?.afterChange).toHaveLength(2)
    expect(articles.hooks?.afterDelete).toHaveLength(1)
    runAfterChange(articles, { _status: 'published' }, { _status: 'draft' })
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })

  it('does nothing on an autosave', () => {
    runAfterChange(hooked('articles'), { _status: 'draft' }, { _status: 'draft' })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('leaves private collections alone', () => {
    for (const slug of PRIVATE_COLLECTIONS) {
      expect(hooked(slug).hooks?.afterChange).toHaveLength(1)
    }
  })

  it('survives running outside a Next.js request', () => {
    outsideNext = true
    expect(() => revalidateSite()).not.toThrow()
    outsideNext = false
  })
})
