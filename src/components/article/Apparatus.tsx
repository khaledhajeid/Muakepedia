import Link from 'next/link'
import type { ReactNode } from 'react'

import { displayVersion, isNotice } from '@/editorial/versions'
import { ar } from '@/i18n/ar'
import {
  type ApparatusLink,
  type ArticleLinks,
  hasLinks,
  versionHistory,
} from '@/lib/articleApparatus'
import { publicPaths } from '@/lib/publicPaths'
import type { Article } from '@/payload-types'

import { FeedbackButton } from './FeedbackButton'

const t = ar.articleApparatus

export const LICENCE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/'

/** The apparatus sections' anchors, in reading order, for the contents. */
export const APPARATUS_ANCHORS = { links: 'links', credits: 'credits', versions: 'versions' }

const dateFormat = new Intl.DateTimeFormat('ar-u-nu-arab', {
  dateStyle: 'long',
  timeZone: 'Asia/Riyadh',
})
export const formatDay = (iso: string) => dateFormat.format(new Date(iso))

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="mk-apparatus__row">
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function LinkList({ links }: { links: ApparatusLink[] }) {
  return (
    <ul role="list">
      {links.map((l) => (
        <li key={l.href}>
          <Link href={l.href}>{l.title}</Link>
          {l.code && (
            <span lang="en" dir="ltr" className="mk-apparatus__code">
              {l.code}
            </span>
          )}
          {l.note && <span className="mk-apparatus__note">{l.note}</span>}
        </li>
      ))}
    </ul>
  )
}

/**
 * Where the article sits among the other entries (P3-10; Doc 2 §10): its upper, lower and
 * related articles, its knowledge links to the tree by type, its dossiers and its terms.
 * Each row shows only when it has an entry.
 */
export function ArticleLinksSection({ links }: { links: ArticleLinks }) {
  if (!hasLinks(links)) return null
  const { relations } = links
  return (
    <section className="mk-apparatus" aria-labelledby={APPARATUS_ANCHORS.links}>
      <h2 id={APPARATUS_ANCHORS.links}>{t.links}</h2>
      <dl>
        {(['broader', 'narrower', 'related'] as const).map(
          (type) =>
            relations[type].length > 0 && (
              <Row key={type} term={t.relations[type]}>
                <LinkList links={relations[type]} />
              </Row>
            ),
        )}
        {links.crossLinks.map(({ type, links: nodes }) => (
          <Row key={type} term={t.crossLinks(ar.tree.linkTypes[type])}>
            <LinkList links={nodes} />
          </Row>
        ))}
        {links.dossier && (
          <Row term={t.dossier}>
            <LinkList links={[links.dossier]} />
          </Row>
        )}
        {links.relatedDossiers.length > 0 && (
          <Row term={t.relatedDossiers}>
            <LinkList links={links.relatedDossiers} />
          </Row>
        )}
        {links.terms.length > 0 && (
          <Row term={t.terms}>
            <LinkList links={links.terms} />
          </Row>
        )}
      </dl>
    </section>
  )
}

export type CreditsArticle = Pick<
  Article,
  'code' | 'scientificEditorName' | 'creditedReviewers' | 'disclosures' | 'acknowledgements'
>

/** Paragraphs as the editor kept them apart. */
const paragraphs = (text: string | null | undefined) =>
  (text ?? '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)

/**
 * Who answers for the article and what it declares (Doc 2 §8, §10): the scientific editor,
 * the reviewers who agreed to be named, conflicts of interest, substantial AI use, the
 * acknowledgements, the licence and where to send a correction: the page's feedback leaf when
 * it takes feedback (P4-01), else a mail to the site's address. The rules for what is public
 * are applied here too, so a staff preview shows what readers will see.
 */
export function CreditsSection({
  article,
  contactEmail,
  feedbackOpen = false,
}: {
  article: CreditsArticle
  contactEmail?: string | null
  /** The page's action bar takes feedback; the line opens its leaf as an error report. */
  feedbackOpen?: boolean
}) {
  const editor = article.scientificEditorName?.trim()
  const reviewers = (article.creditedReviewers ?? []).filter((r) => r.name?.trim())
  const d = article.disclosures ?? {}
  const coi =
    d.coi === 'declared' && d.coiStatement?.trim()
      ? paragraphs(d.coiStatement)
      : d.coi === 'none'
        ? [t.coiNone]
        : []
  const ai = d.aiUse === 'substantial' ? paragraphs(d.aiStatement) : []
  const thanks = paragraphs(article.acknowledgements)
  const subject = article.code ? t.feedbackSubject(article.code) : undefined
  const mailto =
    contactEmail &&
    `mailto:${contactEmail}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`

  return (
    <section className="mk-apparatus" aria-labelledby={APPARATUS_ANCHORS.credits}>
      <h2 id={APPARATUS_ANCHORS.credits}>{t.credits}</h2>
      <dl>
        {editor && <Row term={t.editor}>{editor}</Row>}
        {reviewers.length > 0 && (
          <Row term={t.reviewers}>
            <ul role="list">
              {reviewers.map((r) => (
                <li key={r.id ?? r.name}>
                  {r.name}
                  <span className="mk-apparatus__note">{t.reviewKinds[r.kind]}</span>
                </li>
              ))}
            </ul>
          </Row>
        )}
        {coi.length > 0 && (
          <Row term={t.coi}>
            {coi.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </Row>
        )}
        {ai.length > 0 && (
          <Row term={t.aiUse}>
            {ai.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </Row>
        )}
        {thanks.length > 0 && (
          <Row term={t.acknowledgements}>
            {thanks.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </Row>
        )}
        <Row term={t.licence}>
          <p>
            {t.licenceText}{' '}
            <a href={LICENCE_URL} rel="license noopener" lang="en" dir="ltr">
              CC BY-SA 4.0
            </a>
          </p>
        </Row>
        {feedbackOpen ? (
          <Row term={t.feedback}>
            <p>
              <FeedbackButton>{t.feedbackLink}</FeedbackButton>
            </p>
          </Row>
        ) : (
          mailto && (
            <Row term={t.feedback}>
              <p>
                <a href={mailto}>{t.feedbackLink}</a>
              </p>
            </Row>
          )
        )}
      </dl>
    </section>
  )
}

/**
 * The article's versions, newest first (Doc 2 §9.1): each at its fixed address, with its
 * date, the kind of change and its line; a substantial correction or a restored text with
 * the reason readers are given. `current` is the version this page shows.
 */
export function VersionsSection({
  code,
  changelog,
  current,
}: {
  code: string | null | undefined
  changelog: Article['changelog']
  current: string | null | undefined
}) {
  const entries = versionHistory(changelog)
  if (!entries.length) return null
  return (
    <section className="mk-apparatus mk-versions" aria-labelledby={APPARATUS_ANCHORS.versions}>
      <h2 id={APPARATUS_ANCHORS.versions}>{t.versions}</h2>
      <ol role="list">
        {entries.map((e) => {
          const label = t.version(displayVersion(e.version))
          const here = e.version === current
          const kind = t.changeKinds[e.kind]
          // The system's own line for a first publication only repeats the kind.
          const note = e.note?.trim().replace(/\.$/, '') === kind ? undefined : e.note?.trim()
          const reason = isNotice(e.kind) ? e.reason?.trim() : undefined
          return (
            <li key={e.id ?? e.version} aria-current={here ? 'true' : undefined}>
              <p className="mk-versions__head">
                {code && !here ? (
                  <Link href={publicPaths.articleVersion(code, e.version)}>{label}</Link>
                ) : (
                  <strong>{label}</strong>
                )}
                {here && <span className="mk-versions__current">{t.current}</span>}
                <time dateTime={e.date}>{formatDay(e.date)}</time>
                <span>{kind}</span>
              </p>
              {note && <p>{note}</p>}
              {reason && reason !== note && <p className="mk-versions__reason">{reason}</p>}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

/**
 * At the head of a version that a substantial correction or a restored text produced: what
 * happened, when and why, and the way to the history (Doc 2 §9.1).
 */
export function CorrectionNotice({ entry }: { entry: NonNullable<Article['changelog']>[number] }) {
  const v = displayVersion(entry.version)
  const when = formatDay(entry.date)
  const reason = entry.reason?.trim() || entry.note?.trim()
  return (
    <aside className="mk-correction" aria-labelledby="mk-correction-label">
      <p id="mk-correction-label" className="mk-correction__label">
        {t.notice}
      </p>
      <p>{entry.kind === 'restore' ? t.restoredIn(v, when) : t.noticeIn(v, when)}</p>
      {reason && <p>{reason}</p>}
      <p className="mk-correction__more">
        <a href={`#${APPARATUS_ANCHORS.versions}`}>{t.noticeHistory}</a>
      </p>
    </aside>
  )
}

/** The apparatus sections as contents entries, after the references. */
export function apparatusContents(links: ArticleLinks, changelog: Article['changelog']) {
  return [
    { id: APPARATUS_ANCHORS.links, text: t.links, present: hasLinks(links) },
    { id: APPARATUS_ANCHORS.credits, text: t.credits, present: true },
    { id: APPARATUS_ANCHORS.versions, text: t.versions, present: (changelog?.length ?? 0) > 0 },
  ]
}

/**
 * The source line of a printed copy (P3-11): where the paper came from, and the version's fixed
 * address, so a printout or saved PDF can be cited and traced back. Hidden on screen.
 */
export function PrintSource({
  code,
  version,
  url,
}: {
  code: string
  version: string
  url: string
}) {
  const p = ar.articleActions
  return (
    <p className="mk-print-source">
      <span>{p.printSource}</span>
      <span lang="en" dir="ltr">
        {code}
      </span>
      <span>{p.printVersion(displayVersion(version))}</span>
      <span>
        {p.printAddress}{' '}
        <span lang="en" dir="ltr">
          {url}
        </span>
      </span>
    </p>
  )
}
