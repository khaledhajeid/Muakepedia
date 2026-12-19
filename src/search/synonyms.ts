import { MAX_SYNONYMS_PER_GROUP } from './config'
import { cliticStem, fold } from './fold'

/*
 * Synonyms, expanded into the documents rather than left to Meilisearch. Meilisearch
 * normalizes its synonym list by guessing each entry's language with no locale to restrict it,
 * and takes many Arabic words for Persian (ك → ک, ي → ی: measured on v1.59, «كمبيوترتست» and
 * «في» are stored that way), so an Arabic query never meets them. Instead each document
 * carries, in a low-ranked attribute, the other names of every term it mentions: a search for
 * «حاسوب» finds the article that says «كمبيوتر», whichever spelling the reader typed.
 */

/** A word without its article or proclitic: «والحاسوب», «الحاسوب», «حاسوب» → «حاسوب». */
const bare = (word: string): string => {
  const stem = cliticStem(word) ?? word
  const m = /^ال(\p{L}{2,})$/u.exec(stem)
  return m ? m[1] : stem
}

const words = (folded: string): string[] =>
  folded
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map(bare)

export type SynonymMatcher = {
  /** The other members of every group a member of which occurs in the text, folded. */
  expand: (folded: string) => string
  /** Number of distinct members. */
  size: number
}

/** Groups of names that mean the same: a concept's terms, a node's names. */
export function synonymMatcher(groups: string[][]): SynonymMatcher {
  const folded = groups
    .map((g) =>
      [...new Set(g.map((n) => fold(n)).filter(Boolean))].slice(0, MAX_SYNONYMS_PER_GROUP),
    )
    .filter((g) => g.length > 1)
  // Members by their first bare word, each with its whole bare word sequence.
  const byFirst = new Map<string, { seq: string[]; group: number }[]>()
  folded.forEach((group, i) => {
    for (const member of group) {
      const seq = words(member)
      if (!seq.length) continue
      const list = byFirst.get(seq[0]) ?? []
      list.push({ seq, group: i })
      byFirst.set(seq[0], list)
    }
  })
  const size = new Set(folded.flat()).size

  const expand = (text: string): string => {
    if (!byFirst.size || !text) return ''
    const seq = words(text)
    const hit = new Set<number>()
    const present = new Set<string>()
    seq.forEach((w, i) => {
      for (const cand of byFirst.get(w) ?? []) {
        if (cand.seq.every((x, k) => seq[i + k] === x)) {
          hit.add(cand.group)
          present.add(cand.seq.join(' '))
        }
      }
    })
    const out = new Set<string>()
    for (const g of hit) {
      for (const member of folded[g]) if (!present.has(words(member).join(' '))) out.add(member)
    }
    return [...out].sort().join(' · ')
  }
  return { expand, size }
}

export const NO_SYNONYMS: SynonymMatcher = { expand: () => '', size: 0 }
