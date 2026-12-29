import { Icon } from '@/components/article/icons'
import { ArticleBody, bodyContext, Footnotes, hasText } from '@/components/body/render'
import { Breadcrumbs } from '@/components/site/Breadcrumbs'
import { dateFormat } from '@/components/site/entries'
import { displayVersion } from '@/editorial/versions'
import { ar } from '@/i18n/site'
import { POLICIES_PATH, POLICY_PATHS, type PolicyPage } from '@/lib/policyPages'
import { siteUrl } from '@/lib/siteUrl'

import { PrintButton } from './PrintButton'

const t = ar.policyPages

const day = (iso: string) => dateFormat.format(new Date(iso))

const sizeFormat = (unit: 'kilobyte' | 'megabyte') =>
  new Intl.NumberFormat('ar-u-nu-arab', { style: 'unit', unit, maximumFractionDigits: 1 })

/** A file's size in the reader's terms: kilobytes under a megabyte, megabytes above. */
export const fileSize = (bytes: number) =>
  bytes < 1_000_000
    ? sizeFormat('kilobyte').format(Math.max(1, Math.round(bytes / 1000)))
    : sizeFormat('megabyte').format(bytes / 1_000_000)

/**
 * A foundational document (P3-17; PLAN §3.7) set like an entry of the edition: a one-crumb
 * trail back to the policies, the rubric title, a hairline-bounded line with the version,
 * the effective date and the PDF, then print, the text in the reading measure, and the
 * versions. The HTML is the reference; the PDF, when there is one, is a copy for download.
 */
export function PolicyDocument({ page }: { page: PolicyPage }) {
  const ctx = page.body ? bodyContext(page.body, page.bodyData) : null
  const { version } = page
  const versions = [version, ...page.history]
  const address = `${siteUrl()}${POLICY_PATHS[page.slug]}`

  return (
    <article className="mx-auto max-w-page px-5 pb-8 sm:px-8">
      <header className="mx-auto max-w-measure pt-12 pb-8 text-center sm:pt-16">
        <Breadcrumbs label={t.trail} crumbs={[{ href: POLICIES_PATH, name: t.nav }]} />
        <h1 className="mt-8 text-4xl leading-tight font-bold text-balance text-rubric">
          {page.title}
        </h1>
        <p className="mt-6 flex flex-wrap justify-center gap-x-4 gap-y-1 border-y border-rule py-2 font-label text-sm text-ink-muted">
          <span className="font-bold text-ink">{t.version(displayVersion(version.label))}</span>
          <span>
            <time dateTime={version.effectiveDate}>{t.effective(day(version.effectiveDate))}</time>
          </span>
          {page.pdf && (
            <a
              href={page.pdf.url}
              type="application/pdf"
              download
              className="inline-flex items-center gap-1.5 text-rubric no-underline hover:text-rubric-hover hover:underline"
            >
              <Icon name="download" className="size-4" />
              <span>
                {t.pdf}
                {page.pdf.filesize ? ` ${t.pdfSize(fileSize(page.pdf.filesize))}` : ''}
              </span>
            </a>
          )}
        </p>
        <p className="mk-print-source">
          <span>{t.printSource}</span>
          <span>{t.version(displayVersion(version.label))}</span>
          <span lang="en" dir="ltr">
            {address}
          </span>
        </p>
        <div className="mk-actions">
          <PrintButton label={t.print} />
        </div>
      </header>

      {ctx && hasText(page.body) && (
        <div className="mx-auto max-w-measure">
          <ArticleBody state={page.body} ctx={ctx} />
          <Footnotes state={page.body} ctx={ctx} />
        </div>
      )}

      <section
        className="mk-apparatus mk-versions mx-auto max-w-measure"
        aria-labelledby="versions"
      >
        <h2 id="versions">{t.versions}</h2>
        <ol role="list">
          {versions.map((v, i) => (
            <li key={v.label} aria-current={i === 0 ? 'true' : undefined}>
              <p className="mk-versions__head">
                <strong>{t.version(displayVersion(v.label))}</strong>
                {i === 0 && <span className="mk-versions__current">{t.current}</span>}
                <time dateTime={v.effectiveDate}>{t.effective(day(v.effectiveDate))}</time>
              </p>
              {v.changeSummary &&
                v.changeSummary
                  .split(/\n+/)
                  .map((line) => line.trim())
                  .filter(Boolean)
                  .map((line, j) => <p key={j}>{line}</p>)}
            </li>
          ))}
        </ol>
      </section>
    </article>
  )
}
