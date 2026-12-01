/* eslint-disable @next/next/no-img-element -- Payload graphics render outside next/image's optimisation path */
import { ar } from '@/i18n/ar'

/** Full lockup for the admin login view: mark, encyclopedia name, panel label. */
export function Logo() {
  return (
    <span className="mk-admin-logo">
      <span className="mk-admin-logo__mark" aria-hidden="true">
        <img src="/brand/mark-brand.png" alt="" width={72} height={72} className="mk-on-light" />
        <img src="/brand/mark-light.png" alt="" width={72} height={72} className="mk-on-dark" />
      </span>
      <span className="mk-admin-logo__name">{ar.site.name}</span>
      <span className="mk-admin-logo__panel">{ar.admin.panelName}</span>
    </span>
  )
}
