import config from '@payload-config'
import { getPayload } from 'payload'
import type { ReactNode } from 'react'

import { TombstoneProvider } from '@/components/article/NotFoundOrTombstone'
import { Tombstone } from '@/components/article/Tombstone'
import { loadTombstoneByCode } from '@/lib/tombstone'

/**
 * Hands an archived article's tombstone to the not-found file of its code and its versions
 * (see NotFoundOrTombstone).
 */
export default async function CodeLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ code: string }>
}) {
  const { code } = await params
  const tombstone = await loadTombstoneByCode(await getPayload({ config }), code)
  return (
    <TombstoneProvider tombstone={tombstone && <Tombstone tombstone={tombstone} />}>
      {children}
    </TombstoneProvider>
  )
}
