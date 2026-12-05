/**
 * Footnotes (P2-02): content notes — explanations and asides, never citations (sources are
 * cited author–date through citation nodes, Doc 2 §5.2). A note is an inline block in the
 * body; its number is its position among the body's notes, so it is never stored and always
 * follows the text when notes are added, removed or moved.
 */

export const FOOTNOTE_BLOCK = 'footnote'

/** Longest note, in characters of plain text. A note this long belongs in the body. */
export const FOOTNOTE_MAX_CHARS = 1200

type LexicalJSON = { type?: string; text?: string; children?: LexicalJSON[]; fields?: unknown }

export type Footnote = { id: string; number: number; note: unknown }

const isFootnote = (
  node: LexicalJSON,
): node is LexicalJSON & {
  fields: { id: string; blockType: string; note?: unknown }
} =>
  node.type === 'inlineBlock' &&
  (node.fields as { blockType?: string } | undefined)?.blockType === FOOTNOTE_BLOCK

/** The body's footnotes in reading order, numbered from 1. */
export function collectFootnotes(state: unknown): Footnote[] {
  const out: Footnote[] = []
  const walk = (node: LexicalJSON | undefined) => {
    if (!node) return
    if (isFootnote(node)) {
      out.push({ id: node.fields.id, number: out.length + 1, note: node.fields.note })
      return
    }
    node.children?.forEach(walk)
  }
  walk((state as { root?: LexicalJSON } | null)?.root)
  return out
}

/** Plain text of a (serialized) rich-text value, paragraphs separated by a space. */
export function plainText(state: unknown): string {
  const parts: string[] = []
  const walk = (node: LexicalJSON | undefined) => {
    if (!node) return
    if (typeof node.text === 'string') parts.push(node.text)
    if (node.type === 'linebreak') parts.push(' ')
    node.children?.forEach((child, i) => {
      if (i > 0 && child.children && node.type === 'root') parts.push(' ')
      walk(child)
    })
  }
  walk((state as { root?: LexicalJSON } | null)?.root)
  return parts.join('').replace(/\s+/g, ' ').trim()
}
