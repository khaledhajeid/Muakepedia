import type { Metadata } from 'next'

import { LostPage } from '@/components/site/Lost'
import { ar } from '@/i18n/ar'

const t = ar.errorPages.notFound

export const metadata: Metadata = { title: t.title }

/**
 * The site's 404 (P3-19), in the site's frame: a page that called `notFound()`, and any
 * address no route knows (the catch-all `[...path]` sends them here after checking for a
 * hand-made redirect).
 */
export default function NotFound() {
  return <LostPage title={t.title} body={t.body} />
}
