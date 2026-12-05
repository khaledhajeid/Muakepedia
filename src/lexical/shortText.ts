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

import { AuthorityBlock } from './authority/block'
import { CitationBlock } from './citation/block'
import { safeLinkFeature } from './linkFeature'
import { ChemBlock, MathBlock } from './math/block'
import { PasteCleanupFeature } from './pasteCleanupFeature/feature.server'

/** What may sit inside a sentence anywhere: citations, formulas, authority identifiers. */
export const textInlineBlocks = [CitationBlock, MathBlock, ChemBlock, AuthorityBlock]

/**
 * Short running text (a footnote, a caption, a table cell or source line): paragraphs with
 * bold, italic, sub/superscript, safe links and the inline blocks above. No headings, lists,
 * quotations or footnotes.
 */
export const shortTextFeatures = () => [
  ParagraphFeature(),
  BoldFeature(),
  ItalicFeature(),
  SubscriptFeature(),
  SuperscriptFeature(),
  safeLinkFeature(),
  BlocksFeature({ inlineBlocks: textInlineBlocks }),
  PasteCleanupFeature(),
  InlineToolbarFeature(),
]

/** An editor for short running text (see `shortTextFeatures`). */
export const shortTextEditor = () => lexicalEditor({ features: shortTextFeatures })
