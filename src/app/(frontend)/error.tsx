'use client'

import { ErrorView } from '@/components/site/ErrorView'

/** A page that failed to render (P3-19), inside the site's header and footer. */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorView error={error} retry={retry} />
}
