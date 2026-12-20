import type { Payload } from 'payload'

import type { MediaView } from '@/components/body/render'

/**
 * Portraits and other single images outside an article body (author pages, the team), read
 * as a visitor: the media collection's access rules leave out anything not yet approved.
 */
export async function publicImages(
  payload: Payload,
  ids: (number | null | undefined)[],
): Promise<Map<number, MediaView>> {
  const wanted = [...new Set(ids.filter((id): id is number => id != null))]
  const images = new Map<number, MediaView>()
  if (wanted.length === 0) return images
  const { docs } = await payload.find({
    collection: 'media',
    where: { and: [{ id: { in: wanted } }, { mimeType: { contains: 'image' } }] },
    pagination: false,
    depth: 0,
    overrideAccess: false,
  })
  for (const m of docs) {
    if (!m.url || !m.width || !m.height) continue
    images.set(m.id, {
      id: m.id,
      url: m.url,
      width: m.width,
      height: m.height,
      alt: m.alt,
      caption: m.caption,
      credit: m.credit,
      license: m.license,
      sourceUrl: m.sourceUrl,
    })
  }
  return images
}
