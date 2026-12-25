'use client'

import { createContext, type ReactNode } from 'react'

/**
 * The addresses of the sections listed on this site right now (`siteSections`), for client
 * parts that link to them: the not-found page offers the A–Z index only when it is listed.
 */
export const SiteSectionsContext = createContext<readonly string[]>([])

export function SiteSectionsProvider({
  hrefs,
  children,
}: {
  hrefs: readonly string[]
  children: ReactNode
}) {
  return <SiteSectionsContext value={hrefs}>{children}</SiteSectionsContext>
}
