import config from '@payload-config'
import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { getPayload } from 'payload'

import { ar } from '@/i18n/ar'
import { publicPathOf } from '@/lib/arabicRoutes'
import { resolvePath } from '@/lib/redirects'

// A redirect added in the admin works at once: resolved on every request.
export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ path: string[] }> }

// The not-found file's title, which the browser would otherwise replace with the site's.
export const metadata: Metadata = { title: ar.errorPages.notFound.title }

/**
 * Any address no route knows (P3-19; P1-14): a hand-made redirect if the Super Admin
 * recorded one for it (`resolvePath`, which keeps targets on this site and follows them to
 * their current address), otherwise the site's 404 in the site's frame. Paths under an
 * Arabic route arrive by their folder (`/about/x`) and are looked up by their public form
 * (`/عن-الموسوعة/x`).
 */
export default async function UnknownPath({ params }: Params) {
  const { path } = await params
  const resolved = await resolvePath(
    await getPayload({ config }),
    publicPathOf(`/${path.join('/')}`),
  )
  // Location headers are ASCII: the Arabic path is sent percent-encoded.
  if (resolved.kind === 'redirect') permanentRedirect(encodeURI(resolved.to))
  notFound()
}
