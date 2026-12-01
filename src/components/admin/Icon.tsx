/* eslint-disable @next/next/no-img-element -- Payload graphics render outside next/image's optimisation path */
import { ar } from '@/i18n/ar'

/** Compact brand mark for the admin nav. Swaps to the light mark in Payload's dark theme. */
export function Icon() {
  return (
    <span className="mk-admin-icon">
      <img
        src="/brand/mark-brand.png"
        alt={ar.admin.shortName}
        width={32}
        height={32}
        className="mk-on-light"
      />
      <img
        src="/brand/mark-light.png"
        alt={ar.admin.shortName}
        width={32}
        height={32}
        className="mk-on-dark"
      />
    </span>
  )
}
