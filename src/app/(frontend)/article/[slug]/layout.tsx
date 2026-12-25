import config from '@payload-config'
import { getPayload } from 'payload'
import type { ReactNode } from 'react'

import { TombstoneProvider } from '@/components/article/NotFoundOrTombstone'
import { Tombstone } from '@/components/article/Tombstone'
import { loadTombstoneBySlug } from '@/lib/tombstone'

/** Hands an archived article's tombstone to the not-found file (see NotFoundOrTombstone). */
export default async function ArticleLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const tombstone = await loadTombstoneBySlug(await getPayload({ config }), slug)
  return (
    <TombstoneProvider tombstone={tombstone && <Tombstone tombstone={tombstone} />}>
      {children}
    </TombstoneProvider>
  )
}
