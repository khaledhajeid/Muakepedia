import type { Block } from 'payload'

import { ar } from '../../i18n/ar'
import { plainText } from '../footnotes'
import {
  GALLERY_BLOCK,
  GALLERY_CAPTION_MAX_CHARS,
  GALLERY_MAX_IMAGES,
  GALLERY_MIN_IMAGES,
  mediaIds,
} from '../galleries'
import { shortTextEditor } from '../shortText'

const t = ar.editor.gallery

/** A set of images with one caption (src/lexical/galleries.ts). */
export const GalleryBlock: Block = {
  slug: GALLERY_BLOCK,
  interfaceName: 'GalleryBlock',
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    disableBlockName: true,
    components: { Block: '/lexical/gallery/Preview#GalleryPreview' },
  },
  fields: [
    {
      name: 'images',
      label: t.images,
      type: 'upload',
      relationTo: 'media',
      hasMany: true,
      required: true,
      admin: { description: t.imagesHint },
      validate: (value: unknown) => {
        const count = mediaIds(value).length
        if (count < GALLERY_MIN_IMAGES) return t.errors.tooFew
        if (count > GALLERY_MAX_IMAGES) return t.errors.tooMany
        return true
      },
    },
    {
      name: 'caption',
      label: t.caption,
      type: 'richText',
      admin: { description: t.captionHint },
      editor: shortTextEditor(),
      validate: (value: unknown) =>
        plainText(value).length > GALLERY_CAPTION_MAX_CHARS ? t.errors.captionTooLong : true,
    },
  ],
}
