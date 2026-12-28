'use client'

import { createContext, type ReactNode, use } from 'react'

import { LostPage } from '@/components/site/Lost'
import { ar } from '@/i18n/site'

/**
 * The not-found file of an article's addresses (P3-19): the tombstone when the address is an
 * archived article's (its slug, old slug, code or a version), the plain not-found page
 * otherwise. The page has already sent the 404.
 *
 * `not-found.tsx` takes no props and the pages are cached (P3-20), so it can read neither
 * the params nor the request. The segment's layout does get the params: it looks the
 * tombstone up and hands it down rendered, and the not-found file, rendered inside that
 * layout, picks it up here.
 */
const TombstoneSlot = createContext<ReactNode>(null)

export function TombstoneProvider({
  tombstone,
  children,
}: {
  tombstone: ReactNode
  children: ReactNode
}) {
  return <TombstoneSlot value={tombstone}>{children}</TombstoneSlot>
}

export function NotFoundOrTombstone() {
  const tombstone = use(TombstoneSlot)
  if (tombstone) return tombstone
  return <LostPage title={ar.errorPages.notFound.title} body={ar.errorPages.notFound.body} />
}
