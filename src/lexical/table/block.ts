import {
  BlocksFeature,
  BoldFeature,
  EXPERIMENTAL_TableFeature,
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
import { plainText } from '../footnotes'
import { safeLinkFeature } from '../linkFeature'
import { PasteCleanupFeature } from '../pasteCleanupFeature/feature.server'
import {
  emptyGrid,
  gridShape,
  TABLE_BLOCK,
  TABLE_MAX_COLUMNS,
  TABLE_MAX_ROWS,
  TABLE_SOURCE_MAX_CHARS,
  TABLE_TITLE_MAX_CHARS,
} from '../tables'

const t = ar.editor.table

/** Text a cell or a source line may hold: inline formatting, links and citations. */
const inlineFeatures = () => [
  ParagraphFeature(),
  BoldFeature(),
  ItalicFeature(),
  SubscriptFeature(),
  SuperscriptFeature(),
  safeLinkFeature(),
  BlocksFeature({ inlineBlocks: [CitationBlock, MathBlock, ChemBlock] }),
  PasteCleanupFeature(),
  InlineToolbarFeature(),
]

/** A numbered table in the body (src/lexical/tables.ts): title, grid, source line. */
export const TableBlock: Block = {
  slug: TABLE_BLOCK,
  interfaceName: 'TableBlock',
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    disableBlockName: true,
    components: { Block: '/lexical/table/Preview#TablePreview' },
  },
  fields: [
    {
      name: 'title',
      label: t.title,
      type: 'text',
      required: true,
      admin: { description: t.titleHint },
      validate: (value: unknown) => {
        const title = typeof value === 'string' ? value.trim() : ''
        if (!title) return t.errors.noTitle
        return title.length > TABLE_TITLE_MAX_CHARS ? t.errors.titleTooLong : true
      },
    },
    {
      name: 'grid',
      label: t.grid,
      type: 'richText',
      required: true,
      defaultValue: emptyGrid(),
      admin: { description: t.gridHint },
      editor: lexicalEditor({
        features: () => [...inlineFeatures(), EXPERIMENTAL_TableFeature()],
      }),
      validate: (value: unknown) => {
        const shape = gridShape(value)
        if (shape.tables !== 1) return shape.tables ? t.errors.oneTable : t.errors.noTable
        if (shape.stray) return t.errors.stray
        if (!shape.filled) return t.errors.empty
        if (shape.rows > TABLE_MAX_ROWS) return t.errors.tooManyRows
        if (shape.columns > TABLE_MAX_COLUMNS) return t.errors.tooManyColumns
        return true
      },
    },
    {
      name: 'source',
      label: t.source,
      type: 'richText',
      admin: { description: t.sourceHint },
      editor: lexicalEditor({ features: inlineFeatures }),
      validate: (value: unknown) =>
        plainText(value).length > TABLE_SOURCE_MAX_CHARS ? t.errors.sourceTooLong : true,
    },
  ],
}
