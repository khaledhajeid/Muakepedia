import config from '@payload-config'
import { headers } from 'next/headers'
import { getPayload } from 'payload'

import { LostPage } from '@/components/site/Lost'
import { ar } from '@/i18n/ar'
import { loadTombstoneForPath } from '@/lib/tombstone'

import { Tombstone } from './Tombstone'

/**
 * The not-found file of an article's addresses (P3-19): the tombstone when the address is an
 * archived article's (its slug, old slug, code or a version), the plain not-found page
 * otherwise. The page has already sent the 404; the address comes from the proxy.
 */
export async function NotFoundOrTombstone() {
  const tombstone = await loadTombstoneForPath(
    await getPayload({ config }),
    (await headers()).get('x-pathname'),
  )
  if (tombstone) return <Tombstone tombstone={tombstone} />
  return <LostPage title={ar.errorPages.notFound.title} body={ar.errorPages.notFound.body} />
}
