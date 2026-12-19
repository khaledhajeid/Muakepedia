import { cliticStem, fold } from './fold'

/*
 * Marks the reader's words in the display copies (P3-13). The index searches folded copies
 * that are never shown, so Meilisearch's own highlighting can't mark the titles and summaries
 * readers see; each shown word is folded the same way and compared instead. Pure, so the
 * masthead's suggestions use it in the browser too.
 */

/** A word without its proclitic and article: «والخلية», «بالخلية», «الخلية» → «خليه». */
function bare(folded: string): string {
  const stem = cliticStem(folded) ?? folded
  return stem.length > 4 && stem.startsWith('ال') ? stem.slice(2) : stem
}

/** The query's words as `highlight` compares them; one-letter words are left out. */
export function queryTerms(q: string): string[] {
  const out = new Set<string>()
  for (const word of fold(q).split(/[^\p{L}\p{N}]+/u)) {
    if (word.length < 2) continue
    out.add(bare(word))
  }
  return [...out]
}

export type Segment = { text: string; hit: boolean }

const WORD = /([\p{L}\p{M}\p{N}]+)/u

/**
 * The text cut into runs, each marked when it is one of the query's words. A word matches a
 * term it equals, or that it starts with once the term has three letters («خلي» marks
 * «الخلية»), so the word being typed is marked as it grows.
 */
export function highlight(text: string, terms: string[]): Segment[] {
  if (!terms.length || !text) return [{ text, hit: false }]
  const segments: Segment[] = []
  const push = (part: string, hit: boolean) => {
    const last = segments[segments.length - 1]
    if (last && last.hit === hit) last.text += part
    else segments.push({ text: part, hit })
  }
  for (const part of text.split(WORD)) {
    if (!part) continue
    const word = WORD.test(part) ? bare(fold(part)) : ''
    const hit =
      word !== '' && terms.some((t) => word === t || (t.length >= 3 && word.startsWith(t)))
    push(part, hit)
  }
  return segments
}
