import {
  BlockquoteFeature,
  BlocksFeature,
  BoldFeature,
  FixedToolbarFeature,
  HeadingFeature,
  IndentFeature,
  InlineToolbarFeature,
  ItalicFeature,
  lexicalEditor,
  OrderedListFeature,
  ParagraphFeature,
  SubscriptFeature,
  SuperscriptFeature,
  UnorderedListFeature,
} from '@payloadcms/richtext-lexical'

import { ar } from '../i18n/ar'
import { CitationBlock } from './citation/block'
import { FigureBlock } from './figure/block'
import { FootnoteBlock } from './footnote/block'
import { safeLinkFeature } from './linkFeature'
import { PasteCleanupFeature } from './pasteCleanupFeature/feature.server'
import { TableBlock } from './table/block'

/**
 * The rich-text editor for every rich-text field (articles, About, editorial policy).
 *
 * Kept deliberately small for an encyclopedia: section headings h2–h4 (the title is the page's
 * h1), bold, italic, sub/superscript (formulas, units), lists, quotations and links (external,
 * or internal to an article). No alignment, colours, underline or strikethrough: typography is
 * the site's. Citations are author–date inline blocks pointing at References
 * (src/lexical/citations.ts); footnotes (content notes) are inline blocks numbered by position
 * (src/lexical/footnotes.ts); figures and tables are numbered blocks (src/lexical/figures.ts,
 * src/lexical/tables.ts). Math arrives as its own node in a later phase-2 task. Pastes from Word/Google Docs are cleaned first (`PasteCleanupFeature`).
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
    safeLinkFeature(),
    // Sources are cited author–date (citations); footnotes are content notes only.
    BlocksFeature({
      blocks: [FigureBlock, TableBlock],
      inlineBlocks: [CitationBlock, FootnoteBlock],
    }),
    PasteCleanupFeature(),
    FixedToolbarFeature(),
    InlineToolbarFeature(),
  ],
})
