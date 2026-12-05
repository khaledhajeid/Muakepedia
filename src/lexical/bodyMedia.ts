import { FIGURE_BLOCK, figureMediaId, type FigureFields } from './figures'
import { GALLERY_BLOCK, mediaIds } from './galleries'

type LexicalJSON = { type?: string; children?: LexicalJSON[]; fields?: unknown }

/**
 * Ids of the images the body shows (its figures and galleries), in reading order, without
 * repeats. Kept on the article as `bodyMedia`: they can't be deleted from the library, and
 * the article can't be published while one still awaits approval.
 */
export function bodyMediaIds(state: unknown): (number | string)[] {
  const seen = new Set<string>()
  const ids: (number | string)[] = []
  const add = (id: number | string | null) => {
    if (id == null || seen.has(String(id))) return
    seen.add(String(id))
    ids.push(id)
  }
  const walk = (node: LexicalJSON | undefined) => {
    if (!node) return
    if (node.type === 'block') {
      const fields = (node.fields ?? {}) as { blockType?: string; images?: unknown }
      if (fields.blockType === FIGURE_BLOCK) return add(figureMediaId(fields as FigureFields))
      if (fields.blockType === GALLERY_BLOCK) return mediaIds(fields.images).forEach(add)
    }
    node.children?.forEach(walk)
  }
  walk((state as { root?: LexicalJSON } | null)?.root)
  return ids
}
