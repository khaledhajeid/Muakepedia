/*
 * The A–Z index's order (P3-14): entries filed under the first letter of their title in the
 * Arabic alphabet (hijāʾī order), the definite article «ال» set aside, as Arabic reference
 * works file them («الخلية» under خ). Titles that open with no Arabic letter (a Latin name,
 * a digit) go to a last group.
 */

/** The 28 letters in hijāʾī order. */
export const ARABIC_LETTERS = [
  'ا',
  'ب',
  'ت',
  'ث',
  'ج',
  'ح',
  'خ',
  'د',
  'ذ',
  'ر',
  'ز',
  'س',
  'ش',
  'ص',
  'ض',
  'ط',
  'ظ',
  'ع',
  'غ',
  'ف',
  'ق',
  'ك',
  'ل',
  'م',
  'ن',
  'ه',
  'و',
  'ي',
] as const

export type ArabicLetter = (typeof ARABIC_LETTERS)[number]

/** The group of titles that open with no Arabic letter. */
export const OTHER = 'other' as const

export type IndexLetter = ArabicLetter | typeof OTHER

/** Variant forms filed under their base letter. */
const BASE: Record<string, ArabicLetter> = {
  أ: 'ا',
  إ: 'ا',
  آ: 'ا',
  ٱ: 'ا',
  ء: 'ا',
  ؤ: 'و',
  ئ: 'ي',
  ى: 'ي',
  ی: 'ي',
  ک: 'ك',
  ة: 'ه',
}

const LETTERS = new Set<string>(ARABIC_LETTERS)

/** Harakat, Quranic marks, superscript alif and tatweel: never letters of the order. */
const MARKS = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g
/** Opening punctuation and spaces a title may start with («», quotes, brackets). */
const LEADING = /^[\s«»"'“”‘’()[\]{}<>\-–—.,،:;!?؟]+/u

/**
 * A title as the index sorts it: marks and leading punctuation dropped, and «ال» set aside
 * when a word of at least two letters follows it. Only a bare alif opens the article:
 * «ألياف» (hamza) keeps its alif.
 */
export function sortKey(title: string): string {
  const bare = title.normalize('NFC').replace(MARKS, '').replace(LEADING, '').trim()
  return /^ال\p{L}{2}/u.test(bare) ? bare.slice(2) : bare
}

/** The letter a title is filed under. */
export function letterOf(title: string): IndexLetter {
  const first = sortKey(title).charAt(0)
  if (LETTERS.has(first)) return first as ArabicLetter
  return BASE[first] ?? OTHER
}

const collator = new Intl.Collator('ar', { sensitivity: 'base', numeric: true })

/** Two titles in index order: by their sort keys, then as written. */
export function compareTitles(a: string, b: string): number {
  return collator.compare(sortKey(a), sortKey(b)) || collator.compare(a, b)
}

export type LetterGroup<T> = { letter: IndexLetter; entries: T[] }

/**
 * Entries grouped by letter, in alphabet order with the other group last, each group in
 * index order. Letters with no entries are left out.
 */
export function groupByLetter<T extends { title: string }>(entries: T[]): LetterGroup<T>[] {
  const groups = new Map<IndexLetter, T[]>()
  for (const entry of [...entries].sort((a, b) => compareTitles(a.title, b.title))) {
    const letter = letterOf(entry.title)
    const group = groups.get(letter)
    if (group) group.push(entry)
    else groups.set(letter, [entry])
  }
  return [...ARABIC_LETTERS, OTHER].flatMap((letter) => {
    const group = groups.get(letter)
    return group ? [{ letter, entries: group }] : []
  })
}

/** The anchor of a letter's group on the index page (`حرف-ب`, `حرف-أخرى`). */
export const letterAnchor = (letter: IndexLetter) => `حرف-${letter === OTHER ? 'أخرى' : letter}`
