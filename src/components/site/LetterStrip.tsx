import { ARABIC_LETTERS, letterAnchor, OTHER, type IndexLetter } from '@/lib/alphabet'
import { ar } from '@/i18n/site'

const t = ar.azPage

/**
 * The alphabet as a ruled line of letters (DESIGN.md "A–Z index"): a letter with entries
 * links to its group on the index page; one without is set muted, as text, so nothing links
 * to an empty place. The other group shows only when it has entries.
 */
export function LetterStrip({
  counts,
  base = '',
}: {
  counts: ReadonlyMap<IndexLetter, number>
  /** The index page's path when the strip sits elsewhere (the home); empty on the page. */
  base?: string
}) {
  const letters: IndexLetter[] = [...ARABIC_LETTERS, ...(counts.get(OTHER) ? [OTHER] : [])]
  return (
    <nav aria-label={t.letters}>
      <ul
        role="list"
        className="flex flex-wrap justify-center border-y border-rule py-1 md:justify-between"
      >
        {letters.map((letter) => {
          const count = counts.get(letter) ?? 0
          const label = letter === OTHER ? t.other : letter
          const cell = `flex min-h-11 min-w-[1.875rem] items-center justify-center ${letter === OTHER ? 'px-2 font-label text-base' : 'text-xl'}`
          return (
            <li key={letter}>
              {count ? (
                <a
                  href={`${base}#${letterAnchor(letter)}`}
                  aria-label={t.letterLink(label, ar.counts.articles(count))}
                  className={`${cell} font-bold text-rubric no-underline hover:text-rubric-hover hover:underline`}
                >
                  {label}
                </a>
              ) : (
                <span className={`${cell} text-ink-muted`}>
                  {label}
                  <span className="sr-only">، {t.noEntries}</span>
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
