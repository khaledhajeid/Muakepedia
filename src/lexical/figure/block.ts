import {
  BlocksFeature,
  BoldFeature,
  InlineToolbarFeature,
  ItalicFeature,
  lexicalEditor,
  ParagraphFeature,
  SubscriptFeature,
  SuperscriptFeature,
} from '@payloadcms/richtext-lexical'
import type { Block } from 'payload'

import { ar } from '../../i18n/ar'
import { CitationBlock } from '../citation/block'
import { ChemBlock, MathBlock } from '../math/block'
import { FIGURE_BLOCK, FIGURE_CAPTION_MAX_CHARS, FIGURE_SIZES } from '../figures'
import { plainText } from '../footnotes'
import { safeLinkFeature } from '../linkFeature'
import { PasteCleanupFeature } from '../pasteCleanupFeature/feature.server'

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
      editor: lexicalEditor({
        features: () => [
          ParagraphFeature(),
          BoldFeature(),
          ItalicFeature(),
          SubscriptFeature(),
          SuperscriptFeature(),
          safeLinkFeature(),
          BlocksFeature({ inlineBlocks: [CitationBlock, MathBlock, ChemBlock] }),
          PasteCleanupFeature(),
          InlineToolbarFeature(),
        ],
      }),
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
