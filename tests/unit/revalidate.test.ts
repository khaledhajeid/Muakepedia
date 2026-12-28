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

const {
  changesWhatReadersSee,
  PRIVATE_COLLECTIONS,
  revalidateEndpoint,
  revalidateSite,
  revalidateToken,
  withRevalidation,
} = await import('@/lib/revalidate')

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

  it('counts every reader-written collection as private', () => {
    for (const slug of ['feedback', 'contact-messages', 'newsletter-subscribers']) {
      expect(PRIVATE_COLLECTIONS.has(slug)).toBe(true)
    }
  })

  it('leaves private collections alone', () => {
    for (const slug of PRIVATE_COLLECTIONS) {
      expect(hooked(slug).hooks?.afterChange).toHaveLength(1)
    }
  })

  it('outside a Next.js request, does nothing unless a site is named', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    outsideNext = true
    vi.stubEnv('REVALIDATE_URL', '')
    await expect(revalidateSite()).resolves.toBeUndefined()
    expect(fetchSpy).not.toHaveBeenCalled()
    outsideNext = false
    vi.unstubAllEnvs()
    fetchSpy.mockRestore()
  })

  it('outside a Next.js request, asks the named site with the key', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null))
    outsideNext = true
    vi.stubEnv('PAYLOAD_SECRET', 'unit-secret')
    vi.stubEnv('REVALIDATE_URL', 'http://localhost:3100/api/revalidate')
    await revalidateSite()
    expect(fetchSpy).toHaveBeenCalledWith(
      'http://localhost:3100/api/revalidate',
      expect.objectContaining({
        method: 'POST',
        headers: { authorization: `Bearer ${revalidateToken()}` },
      }),
    )
    // An unreachable site is no error for the write that asked.
    fetchSpy.mockRejectedValue(new Error('ECONNREFUSED'))
    await expect(revalidateSite()).resolves.toBeUndefined()
    outsideNext = false
    vi.unstubAllEnvs()
    fetchSpy.mockRestore()
  })
})

describe('POST /api/revalidate', () => {
  beforeEach(() => {
    revalidatePath.mockReset()
    vi.stubEnv('PAYLOAD_SECRET', 'unit-secret')
  })

  const call = (authorization?: string) =>
    revalidateEndpoint.handler({
      headers: new Headers(authorization ? { authorization } : {}),
      t: (key: string) => key,
    } as never) as Response

  it('revalidates with the key', () => {
    expect(call(`Bearer ${revalidateToken()}`).status).toBe(204)
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })

  it('refuses without it or with another', () => {
    expect(call().status).toBe(401)
    expect(call('Bearer nope').status).toBe(401)
    expect(call(`Bearer ${revalidateToken()}x`).status).toBe(401)
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('refuses everything when no secret is configured', () => {
    vi.stubEnv('PAYLOAD_SECRET', '')
    expect(call('Bearer ').status).toBe(401)
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})
