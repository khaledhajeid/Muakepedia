import config from '@payload-config'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getPayload } from 'payload'

import { dateFormat, EmptyNotice, Section } from '@/components/site/entries'
import { displayVersion } from '@/editorial/versions'
import { ar } from '@/i18n/ar'
import { loadPoliciesHub, POLICIES_PATH } from '@/lib/policyPages'

const t = ar.policyPages

// Cached, and rebuilt on the next visit after a publish (src/lib/revalidate.ts); hourly at the
// latest.
export const revalidate = 3600

export const metadata: Metadata = {
  title: t.title,
  description: t.description,
  alternates: { canonical: POLICIES_PATH },
}

const day = (iso: string) => dateFormat.format(new Date(iso))

/**
 * The policies (P3-17): the foundational documents readers can consult, each once published,
 * then the published summaries of the dossier selection decisions (Doc 1 §6, Doc 2 §4.5).
 * Before any document is approved and published, the page says so instead of listing drafts.
 */
export default async function PoliciesPage() {
  const { documents, selections } = await loadPoliciesHub(await getPayload({ config }))

  return (
    <div className="mx-auto max-w-page px-5 pb-8 sm:px-8">
      <header className="mx-auto max-w-measure pt-16 pb-6 text-center sm:pt-20">
        <h1 className="text-4xl leading-tight font-bold text-balance text-rubric">{t.title}</h1>
        <p className="mt-6 text-xl leading-loose text-balance">{t.intro}</p>
      </header>

      {documents.length === 0 && selections.length === 0 && (
        <div className="pt-4 pb-12">
          <EmptyNotice>{t.pending}</EmptyNotice>
        </div>
      )}

      {(documents.length > 0 || selections.length > 0) && (
        <Section id="documents" title={t.documents} size="md">
          {documents.length > 0 ? (
            <ul role="list" className="mt-2">
              {documents.map((doc) => (
                <li key={doc.slug} className="border-b border-rule py-4">
                  <Link
                    href={doc.href}
                    className="text-xl text-ink no-underline hover:text-rubric hover:underline"
                  >
                    {doc.title}
                  </Link>
                  <p className="mt-2 flex flex-wrap items-baseline gap-x-3 font-label text-sm text-ink-muted">
                    <span>{t.version(displayVersion(doc.version.label))}</span>
                    <time dateTime={doc.version.effectiveDate}>
                      {t.effective(day(doc.version.effectiveDate))}
                    </time>
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-6 max-w-measure text-lg leading-loose">{t.pending}</p>
          )}
        </Section>
      )}

      {selections.length > 0 && (
        <Section id="selections" title={t.selections} note={t.selectionsNote} size="md">
          <ul role="list" className="mt-2">
            {selections.map((s) => (
              <li key={s.code} className="border-b border-rule py-5">
                <Link
                  href={s.href}
                  className="text-xl text-ink no-underline hover:text-rubric hover:underline"
                >
                  {s.title}
                </Link>
                <p className="mt-2 flex flex-wrap items-baseline gap-x-3 font-label text-sm text-ink-muted">
                  {s.selectedAt && (
                    <time dateTime={s.selectedAt}>{t.selectedOn(day(s.selectedAt))}</time>
                  )}
                  <span lang="en" dir="ltr" className="text-xs tracking-[0.08em] tabular-nums">
                    {s.code}
                  </span>
                </p>
                {s.summary
                  .split(/\n+/)
                  .map((line) => line.trim())
                  .filter(Boolean)
                  .map((line, i) => (
                    <p key={i} className="mt-3 max-w-measure text-base leading-relaxed">
                      {line}
                    </p>
                  ))}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  )
}
