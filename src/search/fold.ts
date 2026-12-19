import { normalizeArabic } from '@/lib/arabicNormalize'

/*
 * Arabic folding for the search index (docs/PLAN.md §3.9). Meilisearch's own Arabic pipeline
 * (charabia, measured on v1.59) already drops diacritics, folds أ إ آ → ا, ة → ه, ؤ → و and
 * Persian ی → ي, and splits a leading «ال». It leaves ى ≠ ي, ئ, Persian ک, tatweel and
 * Arabic-Indic digits ≠ Latin digits, and does not see the article behind a proclitic
 * («والكيمياء», «بالخلية», «للخلية»). Documents and queries both pass through `fold`, so both
 * sides meet on the same spelling; the clitic stems go to a separate, lower-ranked attribute.
 */

const ARABIC_INDIC = /[٠-٩]/g
const PERSIAN_DIGITS = /[۰-۹]/g

/** One spelling for the variants readers type interchangeably; Latin lower-cased. */
export function fold(value: string): string {
  return normalizeArabic(value)
    .replace(/[یې]/g, 'ي')
    .replace(/ک/g, 'ك')
    .replace(/ئ/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(ARABIC_INDIC, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(PERSIAN_DIGITS, (d) => String(d.charCodeAt(0) - 0x06f0))
}

/**
 * The definite form behind a proclitic, for a word already folded: «والخلية» and «بالخلية» →
 * «الخلية», «للخلية» → «الخلية». Only the article-anchored forms: a bare و/ف/ب/ل/ك is too
 * often part of the word («فكرة» is not «كرة»). Null when the word has none, or what is left
 * would be under three letters after the article.
 */
export function cliticStem(word: string): string | null {
  const m = /^(?:[وف]?[بك]?ال|[وف]?لل)(\p{L}{3,})$/u.exec(word)
  if (!m || /^ال/.test(word)) return null
  return `ال${m[1]}`
}

/** The clitic stems of a folded text, each once, space-separated. */
export function stemsOf(folded: string): string {
  const out = new Set<string>()
  for (const word of folded.split(/[^\p{L}\p{N}]+/u)) {
    const stem = word && cliticStem(word)
    if (stem) out.add(stem)
  }
  return [...out].join(' ')
}

/** A query as the index spells it, trimmed to a sane length. */
export const foldQuery = (q: string, max = 200): string => fold(q.slice(0, max))
