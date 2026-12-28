import Image from 'next/image'
import type { CSSProperties, ReactNode } from 'react'

import { Infobox } from '@/components/body/Infobox'
import { credit, type MediaView } from '@/components/body/render'
import { ar } from '@/i18n/site'
import type { ArticleView } from '@/lib/articleView'
import type { ContentsEntry } from '@/lib/body/contents'
import { countWords, readingMinutes } from '@/lib/body/outline'

import { Contents } from './Contents'
import { Glosses } from './Glosses'
import { ReadingProgress } from './ReadingProgress'

const t = ar.article

/**
 * The lead figure (P3-07, PLAN §5.1 item 3): the article's image above the summary, unnumbered,
 * with its caption and credit. It is the page's largest paint, so it loads at once.
 */
export function LeadFigure({ media }: { media: MediaView }) {
  return (
    <figure
      className="mk-lead"
      style={{ '--w': `${media.width}px`, '--ratio': media.width / media.height } as CSSProperties}
    >
      <Image
        src={media.url}
        alt={media.alt}
        width={media.width}
        height={media.height}
        sizes="(max-width: 42.5rem) calc(100vw - 2.5rem), 40rem"
        loading="eager"
        fetchPriority="high"
      />
      <figcaption>
        {media.caption?.trim() && <>{media.caption.trim()} </>}
        {credit(media)}
      </figcaption>
    </figure>
  )
}

/** A summary's paragraphs: one per line of the field, blank lines and extra spaces dropped. */
export const summaryParagraphs = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

/**
 * The summary block (الموجز, PLAN §5.1 item 6): the article in a paragraph or two, headed by
 * its own length (words and reading time) so a reader knows what the short read costs.
 */
export function Summary({ text }: { text: string }) {
  const paragraphs = summaryParagraphs(text)
  if (!paragraphs.length) return null
  const words = countWords(paragraphs.join(' '))
  return (
    <section className="mk-summary" id="summary" aria-labelledby="summary-title">
      <div className="mk-summary__head">
        <h2 id="summary-title">{t.summary}</h2>
        <p className="mk-summary__facts" aria-label={t.summaryFacts}>
          <span>{t.words(words)}</span>
          <span>{t.readingTime(readingMinutes(words))}</span>
        </p>
      </div>
      {paragraphs.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </section>
  )
}

/**
 * The article's reading column (P3-07, P3-08), shared by the live page, a fixed version and
 * the preview: the opening (lead figure, then the summary), then the text. The infobox and
 * the contents stand in the end margin beside them on wide screens, the infobox like a gloss
 * and the contents held in view below it; on narrow ones they follow the summary, so the
 * reader meets the article's own words first. A progress line follows the reading of the text,
 * and its citations and note calls open leaves (P3-09).
 */
export function ArticleMain({
  lead,
  summary,
  infobox,
  contents = [],
  children,
}: {
  lead?: MediaView | null
  summary?: string | null
  infobox: ArticleView['infobox']
  contents?: ContentsEntry[]
  children: ReactNode
}) {
  const hasSummary = Boolean(summary && summaryParagraphs(summary).length)
  const opening = Boolean(lead) || hasSummary
  const hasInfobox = Boolean(infobox?.entries.length)
  const aside = hasInfobox || contents.length > 0
  const grid = [
    'mk-article__grid',
    aside && 'mk-article__grid--aside',
    aside && opening && 'mk-article__grid--opening',
  ]
  return (
    <div className={grid.filter(Boolean).join(' ')}>
      {opening && (
        <div className="mk-article__opening">
          {lead && <LeadFigure media={lead} />}
          {hasSummary && <Summary text={summary!} />}
        </div>
      )}
      {aside && (
        <div className="mk-article__margin">
          {infobox && hasInfobox && (
            <Infobox title={infobox.title} entries={infobox.entries} nodes={infobox.nodes} />
          )}
          {contents.length > 0 && <Contents entries={contents} />}
        </div>
      )}
      <div className="mk-article__text">
        <ReadingProgress />
        {children}
        <Glosses />
      </div>
    </div>
  )
}
