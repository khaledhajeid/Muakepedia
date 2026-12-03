/**
 * Arabic URL slugs (docs/PLAN.md: `/المؤلفون/محمد-علي`, `/مقالة/التضاد-البيوكيميائي`).
 * Keeps letters and digits of any script, drops diacritics, tatweel and punctuation, joins
 * words with hyphens and lower-cases Latin. Spelling is otherwise kept (no alef or ة
 * folding), so the slug reads like the title. Shared by authors and, later, articles.
 */
export function toSlug(value: string): string {
  return value
    .normalize('NFC')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/ـ/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
}

/** `base`, else `base-2`, `base-3`… : the first candidate `taken` does not reject. */
export async function uniqueSlug(
  base: string,
  taken: (slug: string) => Promise<boolean>,
): Promise<string> {
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? base : `${base}-${n}`
    if (!(await taken(candidate))) return candidate
  }
}
