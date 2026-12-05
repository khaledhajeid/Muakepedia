/**
 * Callouts (P2-07): a short boxed passage set apart from the running text: a note, a
 * definition, an example or a warning. Its kind decides its label and look on the page; it
 * may have a title of its own. The body is short rich text (paragraphs, lists, links,
 * citations, formulas): no headings, figures or footnotes inside a box.
 */

export const CALLOUT_BLOCK = 'callout'

export const CALLOUT_KINDS = ['note', 'definition', 'example', 'warning'] as const
export type CalloutKind = (typeof CALLOUT_KINDS)[number]

export const CALLOUT_TITLE_MAX_CHARS = 120
/** Longest body, in characters of plain text. */
export const CALLOUT_BODY_MAX_CHARS = 1500

export const isCalloutKind = (value: unknown): value is CalloutKind =>
  CALLOUT_KINDS.includes(value as CalloutKind)
