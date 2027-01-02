import { ARABIC_LETTERS, letterAnchor, OTHER, type IndexLetter } from '@/lib/alphabet'
import { ar } from '@/i18n/site'

const t = ar.azPage

/**
 * The alphabet as a row of small arched doors (P6-08): a letter with entries links to its
 * group on the index page; one without is a muted letter with no door, so nothing links to an
 * empty place. The other group shows only when it has entries.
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
      <ul role="list" className="flex flex-wrap justify-center gap-1.5 lg:gap-1">
        {letters.map((letter) => {
          const count = counts.get(letter) ?? 0
          const label = letter === OTHER ? t.other : letter
          const cell = `flex h-12 min-w-10 lg:min-w-9 items-center justify-center rounded-t-full rounded-b-md pt-1 ${letter === OTHER ? 'px-4 text-base' : 'text-xl'}`
          return (
            <li key={letter}>
              {count ? (
                <a
                  href={`${base}#${letterAnchor(letter)}`}
                  aria-label={t.letterLink(label, ar.counts.articles(count))}
                  className={`${cell} bg-ground font-bold text-rubric no-underline transition-colors duration-150 hover:bg-control hover:text-control-ink`}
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
