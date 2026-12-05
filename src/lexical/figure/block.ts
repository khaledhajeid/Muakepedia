import type { Block } from 'payload'

import { ar } from '../../i18n/ar'
import { FIGURE_BLOCK, FIGURE_CAPTION_MAX_CHARS, FIGURE_SIZES } from '../figures'
import { plainText } from '../footnotes'
import { shortTextEditor } from '../shortText'

const t = ar.editor.figure

/** A numbered figure in the body (src/lexical/figures.ts): an image, its caption, its credit. */
export const FigureBlock: Block = {
  slug: FIGURE_BLOCK,
  interfaceName: 'FigureBlock',
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    disableBlockName: true,
    components: { Block: '/lexical/figure/Preview#FigurePreview' },
  },
  fields: [
    {
      name: 'media',
      label: t.media,
      type: 'upload',
      relationTo: 'media',
      required: true,
      admin: { description: t.mediaHint },
    },
    {
      name: 'caption',
      label: t.caption,
      type: 'richText',
      admin: { description: t.captionHint },
      // A caption is a sentence or two: inline formatting, links and citations only.
      editor: shortTextEditor(),
      validate: (value: unknown) =>
        plainText(value).length > FIGURE_CAPTION_MAX_CHARS ? t.errors.tooLong : true,
    },
    {
      name: 'size',
      label: t.size,
      type: 'select',
      defaultValue: 'column',
      options: FIGURE_SIZES.map((value) => ({ value, label: t.sizes[value] })),
    },
  ],
}
