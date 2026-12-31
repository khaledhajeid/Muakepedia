import { ar } from '@/i18n/site'
import { isSafeLinkUrl } from '@/lexical/linkUrl'
import { anchors } from '@/lib/body/outline'
import { formatBibliography } from '@/lib/cite/apa'

import { BackIcon, type BodyData } from './render'

const t = ar.article

/**
 * The reference list (المراجع): every reference the article lists, in the house APA 7 style,
 * Arabic sources first (src/lib/cite/apa.ts). Each entry is the target of the body's in-text
 * citations, and shows its archived copy when it has one, then links back to each place the
 * text cites it (P3-09): one mark for a single place, numbered marks for several.
 */
export function Bibliography({
  data,
  citations,
}: {
  data: BodyData
  /** Each reference's citation anchors in reading order (`BodyContext.citedFrom`). */
  citations?: Map<string, string[]>
}) {
  const items = [...data.references].map(([id, csl]) => ({ ...csl, id }))
  if (!items.length) return null
  const entries = formatBibliography(items)
  return (
    <section className="mk-bibliography" aria-labelledby="references">
      <h2 id="references">{t.references}</h2>
      <ul role="list">
        {entries.map((entry) => (
          <li key={entry.id} id={anchors.reference(entry.id)} dir={entry.dir}>
            <span
              className="mk-ref__entry"
              lang={entry.dir === 'ltr' ? 'en' : undefined}
              // citeproc's output: data escaped, link addresses percent-encoded (apa.ts).
              dangerouslySetInnerHTML={{ __html: entry.html }}
            />
            {entry.archivedUrl && isSafeLinkUrl(entry.archivedUrl) && (
              <>
                {' '}
                <a className="mk-archived" href={entry.archivedUrl} rel="noopener noreferrer">
                  {t.archived}
                </a>
                {entry.originalDead && <OriginalDead />}
              </>
            )}
            <BackLinks sites={citations?.get(entry.id) ?? []} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Kept right to left inside an entry in another language, so its brackets don't turn round. */
const OriginalDead = () => (
  <>
    {' '}
    <span className="mk-ref__dead" dir="rtl" lang="ar">
      {t.originalDead}
    </span>
  </>
)

const digits = new Intl.NumberFormat('ar-u-nu-arab')

function BackLinks({ sites }: { sites: string[] }) {
  if (!sites.length) return null
  if (sites.length === 1) {
    return (
      <>
        {' '}
        <span className="mk-backlinks">
          <a href={`#${sites[0]}`} aria-label={t.backToCitation}>
            <BackIcon />
          </a>
        </span>
      </>
    )
  }
  return (
    <>
      {' '}
      <span className="mk-backlinks">
        <BackIcon />
        {sites.map((site, i) => (
          <a key={site} href={`#${site}`} aria-label={t.backToCitationN(digits.format(i + 1))}>
            {digits.format(i + 1)}
          </a>
        ))}
      </span>
    </>
  )
}
