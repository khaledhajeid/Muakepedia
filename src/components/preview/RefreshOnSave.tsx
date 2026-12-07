'use client'

import { RefreshRouteOnSave } from '@payloadcms/live-preview-react'
import { useRouter } from 'next/navigation'
import { useCallback, useSyncExternalStore } from 'react'

const noop = () => () => {}

/**
 * Re-renders the preview whenever the article is saved or autosaved in the admin's
 * live-preview pane. The admin and the preview share an origin, so the messages are only
 * accepted from this page's own origin; outside the pane nothing is listening.
 */
export function RefreshOnSave() {
  const router = useRouter()
  const refresh = useCallback(() => router.refresh(), [router])
  const origin = useSyncExternalStore(
    noop,
    () => window.location.origin,
    () => null,
  )
  if (!origin) return null
  return <RefreshRouteOnSave refresh={refresh} serverURL={origin} />
}
