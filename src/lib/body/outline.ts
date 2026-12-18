/**
 * What the public renderer (P2-10) needs to know about an article body before drawing it:
 * section headings with their anchors (the table of contents), the numbers of footnotes,
 * figures and tables, and what the body points to elsewhere (references, images, articles),
 * read from the body itself and from the short rich texts held inside its blocks (footnotes,
 * captions, table cells, callouts).
 */

import { collectFigures } from '@/lexical/figures'
import { collectFootnotes, plainText } from '@/lexical/footnotes'
import { linkedArticleId } from '@/lexical/linkFeature'
import { collectTables } from '@/lexical/tables'

export type LexicalNode = {
  type?: string
  text?: string
  tag?: string
  format?: number | string
  direction?: string | null
  children?: LexicalNode[]
  fields?: Record<string, unknown>
  [key: string]: unknown
}

export type Heading = { id: string; level: 2 | 3 | 4; text: string }

export type Outline = {
  headings: Heading[]
  /** A heading node's anchor, looked up by the node itself (headings store no id). */
  headingId: WeakMap<object, string>
  footnotes: Map<string, number>
  figures: Map<string, number>
  tables: Map<string, number>
  /** Words in the running text (not notes, captions or formulas), for the reading time. */
  words: number
}

/** Anchors the page uses for itself; a heading never takes one of them. */
export const RESERVED_ANCHORS = [
  'content',
  'summary',
  'footnotes',
  'references',
  'infobox',
  // The apparatus after the references (P3-10).
  'links',
  'credits',
  'versions',
]

export const anchors = {
  footnote: (n: number) => `fn-${n}`,
  footnoteRef: (n: number) => `fnref-${n}`,
  figure: (n: number) => `figure-${n}`,
  table: (n: number) => `table-${n}`,
  reference: (id: number | string) => `ref-${id}`,
  /** The k-th place (from 1) the text cites a reference: the target of its back-link. */
  citation: (id: number | string, k: number) => `cite-${id}-${k}`,
}

const rootOf = (state: unknown): LexicalNode | undefined => {
  const root = (state as { root?: unknown } | null)?.root
  return root && typeof root === 'object' ? (root as LexicalNode) : undefined
}

/** Rich-text values held in a block's fields (a footnote's note, a caption, a callout body). */
export function nestedStates(node: LexicalNode): LexicalNode[] {
  if (node.type !== 'block' && node.type !== 'inlineBlock') return []
  return Object.values(node.fields ?? {})
    .map(rootOf)
    .filter((root): root is LexicalNode => Boolean(root))
}

/** Every node of a body, nested rich texts included, in reading order. */
export function walkBody(state: unknown, visit: (node: LexicalNode) => void): void {
  const walk = (node: LexicalNode) => {
    visit(node)
    nestedStates(node).forEach(walk)
    node.children?.forEach(walk)
  }
  const root = rootOf(state)
  if (root) walk(root)
}

const TASHKEEL = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g

/** A heading's anchor: its words joined by hyphens, diacritics and punctuation dropped. */
export function slugifyHeading(text: string): string {
  return (
    text
      .normalize('NFC')
      .replace(TASHKEEL, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80)
      .replace(/-+$/, '') || 'section'
  )
}

const LEVELS = { h2: 2, h3: 3, h4: 4 } as const

/** Headings, numbering and length of a body. */
export function outline(state: unknown): Outline {
  const used = new Set(RESERVED_ANCHORS)
  const headings: Heading[] = []
  const headingId = new WeakMap<object, string>()
  for (const node of rootOf(state)?.children ?? []) {
    if (node.type !== 'heading') continue
    const level = LEVELS[node.tag as keyof typeof LEVELS]
    const text = plainText({ root: node })
    if (!level || !text) continue
    const base = slugifyHeading(text)
    let id = base
    for (let n = 2; used.has(id) || /^(fn|fnref|figure|table|ref|cite)-\d/.test(id); n++) {
      id = `${base}-${n}`
    }
    used.add(id)
    headingId.set(node, id)
    headings.push({ id, level, text })
  }

  const byId = (list: { id: string; number: number }[]) =>
    new Map(list.filter((x) => x.id).map((x) => [x.id, x.number]))

  const text = plainText(state)
  return {
    headings,
    headingId,
    footnotes: byId(collectFootnotes(state)),
    figures: byId(collectFigures(state)),
    tables: byId(collectTables(state)),
    words: countWords(text),
  }
}

/** Words in a text, split on whitespace: the count the meta strip and the summary state. */
export const countWords = (text: string): number => {
  const trimmed = text.trim()
  return trimmed ? trimmed.split(/\s+/).length : 0
}

/** Reading speed for Arabic prose, words per minute (silent reading, adults). */
export const WORDS_PER_MINUTE = 180

export const readingMinutes = (words: number): number =>
  words > 0 ? Math.max(1, Math.round(words / WORDS_PER_MINUTE)) : 0

/** Ids of the articles a body links to, nested rich texts included, without repeats. */
export function linkedArticleIds(state: unknown): (number | string)[] {
  const seen = new Set<string>()
  const ids: (number | string)[] = []
  walkBody(state, (node) => {
    if (node.type !== 'link' || node.fields?.linkType !== 'internal') return
    const id = linkedArticleId(node.fields.doc)
    if (id == null || seen.has(String(id))) return
    seen.add(String(id))
    ids.push(id)
  })
  return ids
}
