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
import { FOOTNOTE_BLOCK, FOOTNOTE_MAX_CHARS, plainText } from '../footnotes'
import { safeLinkFeature } from '../linkFeature'
import { PasteCleanupFeature } from '../pasteCleanupFeature/feature.server'

const t = ar.editor.footnote

/** Inline footnote (content note) in the body; numbered by position (src/lexical/footnotes.ts). */
export const FootnoteBlock: Block = {
  slug: FOOTNOTE_BLOCK,
  interfaceName: 'FootnoteBlock',
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    disableBlockName: true,
    components: { Block: '/lexical/footnote/Chip#FootnoteChip' },
  },
  fields: [
    {
      name: 'note',
      label: t.note,
      type: 'richText',
      required: true,
      admin: { description: t.noteHint },
      // A note is short running text: no headings, lists, quotations or nested notes; it may
      // cite a source.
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
      validate: (value: unknown) => {
        const text = plainText(value)
        if (!text) return t.empty
        if (text.length > FOOTNOTE_MAX_CHARS) return t.tooLong
        return true
      },
    },
  ],
}
