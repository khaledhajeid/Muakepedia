'use client'

import { Link, useAuth, useConfig } from '@payloadcms/ui'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'

import { ar } from '@/i18n/ar'

const t = ar.revisions.badge

/**
 * At the top of the admin's navigation: the revision requests waiting on the signed-in
 * person, with a link to them. Editors (and the Super Admin) see requests pending their
 * review; reviewers see their requests sent back for changes. Hidden when there are none.
 * The count comes from the collection's own access (each editor counts only their queue)
 * and is refreshed on every navigation.
 */
export function RevisionBadge() {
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

  const href = `${admin}/collections/revision-requests?${new URLSearchParams({
    'where[status][equals]': status,
  })}`

  return (
    <Link className="mk-revision-badge" href={href} prefetch={false}>
      <span>{reviewer ? t.reviewer : t.editor}</span>
      <span className="mk-revision-badge__count">{count}</span>
    </Link>
  )
}
