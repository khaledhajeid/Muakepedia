'use client'

import { useAuth, useConfig } from '@payloadcms/ui'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'

import { ar } from '@/i18n/ar'

const t = ar.revisions.badge

/**
 * The revision requests waiting on the signed-in person (P2-12), and the list that shows them.
 * Editors (and the Super Admin) see requests pending their review; reviewers see their requests
 * sent back for changes. The count comes from the collection's own access (each editor counts
 * only their queue) and is refreshed on every navigation. Null when there are none.
 */
export function useWaiting(): { count: number; href: string; label: string } | null {
  const { user } = useAuth<{ id: number; role?: string }>()
  const pathname = usePathname()
  const {
    config: {
      routes: { admin, api },
      serverURL,
    },
  } = useConfig()
  const [count, setCount] = useState(0)

  const reviewer = user?.role === 'reviewer'
  const status = reviewer ? 'changesRequested' : 'pending'
  const userId = user?.id

  useEffect(() => {
    if (userId == null) return
    const where = new URLSearchParams({ 'where[status][equals]': status })
    if (reviewer) where.set('where[submitter][equals]', String(userId))
    else if (user?.role === 'editor') where.set('where[assignedEditor][equals]', String(userId))
    let current = true
    fetch(`${serverURL}${api}/revision-requests/count?${where}`, { credentials: 'include' })
      .then((res) => (res.ok ? (res.json() as Promise<{ totalDocs: number }>) : null))
      .then((body) => {
        if (current && body) setCount(body.totalDocs)
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [api, pathname, reviewer, serverURL, status, user?.role, userId])

  if (!count) return null
  return {
    count,
    href: `${admin}/collections/revision-requests?${new URLSearchParams({
      'where[status][equals]': status,
    })}`,
    label: reviewer ? t.reviewer : t.editor,
  }
}
