import type { Metadata } from 'next'
import Link from 'next/link'

import { SearchForm } from '@/components/site/SearchForm'
import { ar } from '@/i18n/ar'

export const metadata: Metadata = {
  title: ar.search.pageTitle,
  robots: { index: false },
}

// Placeholder until Meilisearch search lands (P4).
export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>
}) {
  const { q } = await searchParams
  const query = (Array.isArray(q) ? q[0] : q)?.trim().slice(0, 200) ?? ''

  return (
    <div className="mx-auto max-w-page px-5 pt-16 sm:px-8">
      <h1 className="text-center text-4xl font-bold text-rubric">{ar.search.pageTitle}</h1>
      <div className="mt-10">
        <SearchForm defaultValue={query} />
      </div>
      <div className="mx-auto mt-10 max-w-measure">
        {query && (
          <p className="font-label text-sm text-ink-muted">
            {ar.search.youSearchedFor} <bdi className="text-ink">{query}</bdi>
          </p>
        )}
        <p className="mt-3 text-lg">{ar.search.pending}</p>
        <p className="mt-6">
          <Link href="/">{ar.search.backHome}</Link>
        </p>
      </div>
    </div>
  )
}
