/*
 * Marks left in an imported draft (P6-01) where Word held something the import can't bring
 * over: an image (it needs its alt text, credit and licence from the media library) or an
 * equation (Word's own format; ours are LaTeX). Each shows the editor where to put it back, and
 * an article still holding one can't be published (src/collections/Articles.ts).
 */

export const IMAGE_MARK = '⟦صورة'
export const EQUATION_MARK = '⟦معادلة'

const mark = (start: string, detail: string) => {
  const text = detail.replace(/[⟦⟧]/g, '').replace(/\s+/g, ' ').trim()
  return text ? `${start}: ${text}⟧` : `${start}⟧`
}

export const imageMark = (alt = '') => mark(IMAGE_MARK, alt)
export const equationMark = (text = '') => mark(EQUATION_MARK, text)

/** Whether a body, its tables and notes included, still holds a mark. */
export function hasImportMarks(body: unknown): boolean {
  if (body == null) return false
  const text = JSON.stringify(body)
  return text.includes(IMAGE_MARK) || text.includes(EQUATION_MARK)
}
