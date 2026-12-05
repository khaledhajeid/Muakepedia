/**
 * Figures (P2-04): an image from the media library placed in the body, with its own caption
 * and the image's credit and license. Like footnotes, a figure's number is its position among
 * the body's figures, so it is never stored and always follows the text.
 *
 * The caption is the figure's (it may cite sources); when left empty the image's own caption
 * from the media library is shown. Credit and license always come from the media record, so
 * a figure can't be published without them.
 */

export const FIGURE_BLOCK = 'figure'

export const FIGURE_SIZES = ['column', 'wide'] as const
export type FigureSize = (typeof FIGURE_SIZES)[number]

/** Longest caption, in characters of plain text. */
export const FIGURE_CAPTION_MAX_CHARS = 600

type LexicalJSON = { type?: string; children?: LexicalJSON[]; fields?: unknown }

export type FigureFields = {
  id?: string
  blockType?: string
  media?: number | string | { id: number | string } | null
  caption?: unknown
  size?: FigureSize | null
}

export type Figure = { id: string; number: number; fields: FigureFields }

const isFigure = (node: LexicalJSON): node is LexicalJSON & { fields: FigureFields } =>
  node.type === 'block' &&
  (node.fields as { blockType?: string } | undefined)?.blockType === FIGURE_BLOCK

/** The body's figures in reading order, numbered from 1. */
export function collectFigures(state: unknown): Figure[] {
  const out: Figure[] = []
  const walk = (node: LexicalJSON | undefined) => {
    if (!node) return
    if (isFigure(node)) {
      out.push({ id: String(node.fields.id ?? ''), number: out.length + 1, fields: node.fields })
      return
    }
    node.children?.forEach(walk)
  }
  walk((state as { root?: LexicalJSON } | null)?.root)
  return out
}

/** A figure's media id, whether stored bare or populated. */
export function figureMediaId(fields: FigureFields): number | string | null {
  const media = fields.media
  if (media == null || media === '') return null
  return typeof media === 'object' ? media.id : media
}

/** Ids of the images the body's figures show, in order, without repeats. */
export function figureMediaIds(state: unknown): (number | string)[] {
  const seen = new Set<string>()
  const ids: (number | string)[] = []
  for (const { fields } of collectFigures(state)) {
    const id = figureMediaId(fields)
    if (id == null || seen.has(String(id))) continue
    seen.add(String(id))
    ids.push(id)
  }
  return ids
}
