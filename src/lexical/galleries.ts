/**
 * Galleries (P2-07): a set of images from the media library shown together, with one caption
 * for the set. Each image keeps its own caption, credit and license from its media record, as
 * figures do. A gallery isn't numbered: it is cited as a whole by its place in the text.
 */

export const GALLERY_BLOCK = 'gallery'

export const GALLERY_MIN_IMAGES = 2
export const GALLERY_MAX_IMAGES = 12
export const GALLERY_CAPTION_MAX_CHARS = 600

type MediaRef = number | string | { id: number | string } | null | undefined

/** Media ids, whether stored bare or populated. */
export function mediaIds(value: unknown): (number | string)[] {
  if (!Array.isArray(value)) return []
  return (value as MediaRef[])
    .map((m) => (m != null && typeof m === 'object' ? m.id : m))
    .filter((id): id is number | string => id != null && id !== '')
}
