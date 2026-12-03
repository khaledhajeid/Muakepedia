import type { PayloadHandler, PayloadRequest } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { MEDIA_MIME_TYPES } from '@/collections/Media'
import {
  clientUploadAllowed,
  guardClientUploads,
  guardSignedURLHandler,
} from '@/lib/clientUploadGuard'

const allowed = MEDIA_MIME_TYPES

describe('client upload guard (P1-10)', () => {
  it('accepts the Media image types with a matching extension', () => {
    expect(clientUploadAllowed({ mimeType: 'image/jpeg', filename: 'صورة.JPG' }, allowed)).toBe(
      true,
    )
    expect(clientUploadAllowed({ mimeType: 'image/png', filename: 'a.b.png' }, allowed)).toBe(true)
    expect(clientUploadAllowed({ mimeType: 'image/webp; q=1', filename: 'x.webp' }, allowed)).toBe(
      true,
    )
  })

  it('refuses other types, mismatched or missing extensions, and missing fields', () => {
    for (const body of [
      { mimeType: 'text/html', filename: 'login.html' },
      { mimeType: 'application/javascript', filename: 'x.js' },
      { mimeType: 'image/svg+xml', filename: 'x.svg' },
      { mimeType: 'image/png', filename: 'page.html' },
      { mimeType: 'image/png', filename: 'png' },
      { mimeType: 'image/png' },
      { filename: 'x.png' },
      {},
    ]) {
      expect(clientUploadAllowed(body, allowed), JSON.stringify(body)).toBe(false)
    }
  })

  const request = (body: unknown) => ({ json: async () => body }) as unknown as PayloadRequest

  it('signs only allowed requests, passing the parsed body on', async () => {
    const inner = vi.fn<PayloadHandler>(async (req) => Response.json(await req.json!()))
    const guarded = guardSignedURLHandler(inner, allowed)
    await expect(guarded(request({ mimeType: 'text/html', filename: 'a.html' }))).rejects.toThrow()
    expect(inner).not.toHaveBeenCalled()

    const body = { mimeType: 'image/png', filename: 'a.png', filesize: 10 }
    const res = await guarded(request(body))
    expect(await res.json()).toEqual(body)
  })

  it('wraps the storage endpoint, and fails loudly if it is missing', () => {
    const handler: PayloadHandler = async () => new Response()
    const other = { path: '/other', method: 'get' as const, handler }
    const config = {
      endpoints: [
        { path: '/storage-s3-generate-signed-url', method: 'post' as const, handler },
        other,
      ],
    }
    const plugin = guardClientUploads({
      path: '/storage-s3-generate-signed-url',
      allowed,
      required: true,
    })
    const out = plugin(config as never) as typeof config
    expect(out.endpoints[0]!.handler).not.toBe(handler)
    expect(out.endpoints[1]).toBe(other)
    expect(() => plugin({ endpoints: [other] } as never)).toThrow()
    expect(() =>
      guardClientUploads({ path: '/x', allowed, required: false })({ endpoints: [] } as never),
    ).not.toThrow()
  })
})
