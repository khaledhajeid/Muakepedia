import { ar } from '@/i18n/ar'
import { isSafeLinkUrl } from '@/lexical/linkUrl'
import { anchors } from '@/lib/body/outline'
import { formatBibliography } from '@/lib/cite/apa'

import type { BodyData } from './render'

const t = ar.article

/**
 * The reference list (المراجع): every reference the article lists, in the house APA 7 style,
 * Arabic sources first (src/lib/cite/apa.ts). Each entry is the target of the body's in-text
 * citations, and shows its archived copy when it has one.
 */
export function Bibliography({ data }: { data: BodyData }) {
  const items = [...data.references].map(([id, csl]) => ({ ...csl, id }))
  if (!items.length) return null
  const entries = formatBibliography(items)
  return (
    <section className="mk-bibliography" aria-labelledby="references">
      <h2 id="references">{t.references}</h2>
      <ul>
        {entries.map((entry) => (
          <li key={entry.id} id={anchors.reference(entry.id)} dir={entry.dir}>
            <span
              // citeproc's output: data escaped, link addresses percent-encoded (apa.ts).
              dangerouslySetInnerHTML={{ __html: entry.html }}
            />
            {entry.archivedUrl && isSafeLinkUrl(entry.archivedUrl) && (
              <>
                {' '}
                <a className="mk-archived" href={entry.archivedUrl} rel="noopener noreferrer">
                  {t.archived}
                </a>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
