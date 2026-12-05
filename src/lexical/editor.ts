import {
  BlockquoteFeature,
  BoldFeature,
  FixedToolbarFeature,
  HeadingFeature,
  IndentFeature,
  InlineToolbarFeature,
  ItalicFeature,
  lexicalEditor,
  LinkFeature,
  OrderedListFeature,
  ParagraphFeature,
  SubscriptFeature,
  SuperscriptFeature,
  UnorderedListFeature,
} from '@payloadcms/richtext-lexical'
import type { Field } from 'payload'

import { ar } from '../i18n/ar'
import { isSafeLinkUrl } from './linkUrl'
import { PasteCleanupFeature } from './pasteCleanupFeature/feature.server'

/** A link's URL must pass `isSafeLinkUrl`, on the server too (internal links store no URL). */
const withSafeUrl = (fields: Field[]): Field[] =>
  fields.map((field) =>
    'name' in field && field.name === 'url' && field.type === 'text'
      ? {
          ...field,
          validate: (value: unknown, { siblingData }: { siblingData?: { linkType?: string } }) =>
            siblingData?.linkType === 'internal' || isSafeLinkUrl(value) || ar.editor.unsafeLink,
        }
      : field,
  )

/**
 * The rich-text editor for every rich-text field (articles, About, editorial policy).
 *
 * Kept deliberately small for an encyclopedia: section headings h2–h4 (the title is the page's
 * h1), bold, italic, sub/superscript (formulas, units), lists, quotations and links (external,
 * or internal to an article). No alignment, colours, underline or strikethrough: typography is
 * the site's. Figures, tables, footnotes, citations and math arrive as their own nodes in later
 * phase-2 tasks. Pastes from Word/Google Docs are cleaned first (`PasteCleanupFeature`).
 * Paragraph direction follows its text, so English passages inside Arabic stay left-to-right.
 */
export const richTextEditor = lexicalEditor({
  admin: { placeholder: ar.editor.placeholder },
  features: () => [
    ParagraphFeature(),
    HeadingFeature({ enabledHeadingSizes: ['h2', 'h3', 'h4'] }),
    BoldFeature(),
    ItalicFeature(),
    SubscriptFeature(),
    SuperscriptFeature(),
    UnorderedListFeature(),
    OrderedListFeature(),
    // Tab nests list items; paragraphs and headings are never indented.
    IndentFeature({ disabledNodes: ['paragraph', 'heading', 'quote'], disableTabNode: true }),
    BlockquoteFeature(),
    LinkFeature({
      enabledCollections: ['articles'],
      maxDepth: 1,
      fields: ({ defaultFields }) => withSafeUrl(defaultFields as Field[]),
    }),
    PasteCleanupFeature(),
    FixedToolbarFeature(),
    InlineToolbarFeature(),
  ],
})
