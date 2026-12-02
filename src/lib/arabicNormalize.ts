/**
 * Folds Arabic spelling variants that should compare equal: diacritics and
 * tatweel removed, alef forms (أ إ آ ٱ) → ا, ى → ي, ة → ه, whitespace collapsed,
 * Latin lower-cased. Used for duplicate-name checks on the classification tree
 * and, later, the search index (docs/PLAN.md §3.9).
 */
export function normalizeArabic(value: string): string {
  return value
    .normalize('NFC')
    .replace(/[ؐ-ًؚ-ٰٟۖ-ۭ]/g, '')
    .replace(/ـ/g, '')
    .replace(/[آأإٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}
