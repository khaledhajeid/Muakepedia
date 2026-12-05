import type { PayloadRequest } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import {
  isPendingPrefix,
  placeMedia,
  plannedMoves,
  prefixFor,
  type StoredMedia,
} from '@/lib/mediaPlacement'

/* Pending media live in R2's blocked folder until approved (src/lib/mediaPlacement.ts). */

const doc = (data: Partial<StoredMedia> = {}): StoredMedia => ({
  id: 7,
  status: 'approved',
  filename: 'صورة 1.png',
  prefix: 'media/pending',
  _objectKey: 'abc',
  sizes: { thumbnail: { filename: 'صورة 1-400x300.webp' }, card: { filename: null } },
  ...data,
})

describe('media placement', () => {
  it('maps status to folder, and recognises the pending folder', () => {
    expect(prefixFor('approved')).toBe('media')
    expect(prefixFor('pending')).toBe('media/pending')
    expect(prefixFor(undefined)).toBe('media/pending')
    expect(isPendingPrefix('media/pending')).toBe(true)
    expect(isPendingPrefix('media/pending/abc')).toBe(true)
    expect(isPendingPrefix('media')).toBe(false)
    expect(isPendingPrefix('media/pendingx')).toBe(false)
    expect(isPendingPrefix(undefined)).toBe(false)
  })

  it('plans a copy of the original and every size into the target folder', () => {
    expect(plannedMoves(doc(), 'media')).toEqual([
      { from: 'media/pending/abc/صورة 1.png', to: 'media/abc/صورة 1.png' },
      { from: 'media/pending/abc/صورة 1-400x300.webp', to: 'media/abc/صورة 1-400x300.webp' },
    ])
    // Server uploads have no object-key folder.
    expect(plannedMoves(doc({ _objectKey: null, sizes: null }), 'media')).toEqual([
      { from: 'media/pending/صورة 1.png', to: 'media/صورة 1.png' },
    ])
    expect(plannedMoves(doc({ prefix: 'media' }), 'media')).toEqual([])
    expect(plannedMoves(doc({ filename: null }), 'media')).toEqual([])
  })

  it('copies, points the record there, then removes the old copies once it still points there', async () => {
    const sent: { name: string; input: Record<string, unknown> }[] = []
    const client = {
      send: vi.fn(async (command: { constructor: { name: string }; input: object }) => {
        sent.push({ name: command.constructor.name, input: command.input as never })
        return {}
      }),
    }
    let stored: StoredMedia = doc()
    const req = {
      payload: {
        db: {
          updateOne: vi.fn(async ({ data }: { data: Partial<StoredMedia> }) => {
            stored = { ...stored, ...data }
          }),
          findOne: vi.fn(async () => stored),
        },
        logger: { error: vi.fn() },
      },
    } as unknown as PayloadRequest

    const to = await placeMedia(req, doc(), { client: client as never, bucket: 'b' })
    expect(to).toBe('media')
    expect(stored.prefix).toBe('media')
    await vi.waitFor(() =>
      expect(sent.filter((c) => c.name === 'DeleteObjectCommand')).toHaveLength(2),
    )
    expect(sent[0]).toEqual({
      name: 'CopyObjectCommand',
      input: {
        Bucket: 'b',
        CopySource: `b/media/pending/abc/${encodeURIComponent('صورة 1.png')}`,
        Key: 'media/abc/صورة 1.png',
      },
    })
    expect(sent.at(-1)?.input).toEqual({
      Bucket: 'b',
      Key: 'media/pending/abc/صورة 1-400x300.webp',
    })

    // Nothing to move: no calls at all.
    client.send.mockClear()
    expect(
      await placeMedia(req, doc({ prefix: 'media' }), { client: client as never, bucket: 'b' }),
    ).toBe('media')
    expect(client.send).not.toHaveBeenCalled()
  })

  it('keeps the old copies when the record no longer points at the new folder', async () => {
    const client = { send: vi.fn(async () => ({})) }
    const req = {
      payload: {
        db: {
          updateOne: vi.fn(async () => undefined),
          // As after a rolled-back save: still pending.
          findOne: vi.fn(async () => doc({ prefix: 'media/pending' })),
        },
        logger: { error: vi.fn() },
      },
    } as unknown as PayloadRequest
    await placeMedia(req, doc(), { client: client as never, bucket: 'b' })
    await vi.waitFor(() => expect(req.payload.db.findOne).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 10))
    expect(
      client.send.mock.calls.filter(
        (call) => (call as unknown[])[0]?.constructor.name === 'DeleteObjectCommand',
      ),
    ).toHaveLength(0)
  })

  it('does nothing without R2', async () => {
    const req = { payload: { db: { updateOne: vi.fn() } } } as unknown as PayloadRequest
    expect(await placeMedia(req, doc(), null)).toBe('media/pending')
    expect(req.payload.db.updateOne).not.toHaveBeenCalled()
  })
})
