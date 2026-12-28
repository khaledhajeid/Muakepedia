import Link from 'next/link'

import { LostWays } from '@/components/site/Lost'
import { SearchForm } from '@/components/site/SearchForm'
import { ar } from '@/i18n/site'
import { publicPaths } from '@/lib/publicPaths'
import type { Tombstone as Data } from '@/lib/tombstone'

const t = ar.errorPages.tombstone

/**
 * What an archived article's addresses show (P3-19), set like the withdrawal notice: the
 * strip naming what this is with the code, the title the link pointed at, what happened, the
 * node it sat under, then the search with its title and the ways on. Sent as a 404.
 */
export function Tombstone({ tombstone }: { tombstone: Data }) {
  return (
    <article className="mk-article mx-auto max-w-page px-5 pb-20 sm:px-8">
      <p className="mk-preview-strip mk-withdrawn__strip">
        <strong>{t.label}</strong>
        {tombstone.code && (
          <span lang="en" dir="ltr">
            {tombstone.code}
          </span>
        )}
      </p>
      <header className="mk-article__head">
        <h1>{tombstone.titleAr}</h1>
      </header>
      <section className="mk-withdrawn">
        <p className="mk-withdrawn__reason">{t.body}</p>
        {tombstone.node && (
          <p className="mk-withdrawn__kept">
            {t.node}{' '}
            <Link href={publicPaths.node(tombstone.node.code)}>{tombstone.node.nameAr}</Link>
          </p>
        )}
      </section>
      <div className="mx-auto mt-12 max-w-measure">
        <p className="mb-4 text-center font-label text-sm text-ink-muted">{t.search}</p>
        <SearchForm id="tombstone-search" defaultValue={tombstone.titleAr} />
      </div>
      <LostWays />
    </article>
  )
}
