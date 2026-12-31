'use client'

import { Link, useAuth, useConfig } from '@payloadcms/ui'
import { usePathname } from 'next/navigation'

import { ar } from '@/i18n/ar'

/** The import page in the admin's navigation, for those who may use it (P6-01). */
export function ImportLink() {
  const { user } = useAuth<{ id: number; role?: string }>()
  const pathname = usePathname()
  const {
    config: {
      routes: { admin },
    },
  } = useConfig()
  if (user?.role !== 'superAdmin' && user?.role !== 'editor') return null
  const href = `${admin}/import`
  return (
    <Link
      className="mk-import-link"
      href={href}
      prefetch={false}
      aria-current={pathname === href ? 'page' : undefined}
    >
      {ar.import.nav}
    </Link>
  )
}
