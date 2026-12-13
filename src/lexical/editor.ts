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
import { CalloutBlock } from './callout/block'
import { FigureBlock } from './figure/block'
import { FootnoteBlock } from './footnote/block'
import { GalleryBlock } from './gallery/block'
import { GlossaryTermBlock } from './glossary/block'
import { safeLinkFeature } from './linkFeature'
import { EquationBlock } from './math/block'
import { PasteCleanupFeature } from './pasteCleanupFeature/feature.server'
import { textInlineBlocks } from './shortText'
import { TableBlock } from './table/block'
import { VideoBlock } from './video/block'

/**
 * The rich-text editor for every rich-text field (articles, About, editorial policy).
 *
 * Kept deliberately small for an encyclopedia: section headings h2–h4 (the title is the page's
 * h1), bold, italic, sub/superscript (formulas, units), lists, quotations and links (external,
 * or internal to an article). No alignment, colours, underline or strikethrough: typography is
 * the site's. Citations are author–date inline blocks pointing at References
 * (src/lexical/citations.ts); footnotes (content notes) are inline blocks numbered by position
 * (src/lexical/footnotes.ts); figures and tables are numbered blocks (src/lexical/figures.ts,
 * src/lexical/tables.ts); formulas are LaTeX (math) or mhchem (chemistry) sources rendered by
 * KaTeX, inline or as an equation on its own line (src/lexical/math.ts); galleries, callouts
 * and embedded videos are blocks (src/lexical/galleries.ts, callouts.ts, video.ts), and a
 * term's identifier in an authority file (MeSH, Wikidata, …) is an inline link
 * (src/lexical/authorities.ts); a term of the term base is an inline link to its concept
 * (src/lexical/glossary.ts). Pastes from Word/Google Docs are cleaned first
 * (`PasteCleanupFeature`).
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
      blocks: [FigureBlock, GalleryBlock, TableBlock, EquationBlock, CalloutBlock, VideoBlock],
      inlineBlocks: [
        textInlineBlocks[0],
        GlossaryTermBlock,
        FootnoteBlock,
        ...textInlineBlocks.slice(1),
      ],
    }),
    PasteCleanupFeature(),
    FixedToolbarFeature(),
    InlineToolbarFeature(),
  ],
})
