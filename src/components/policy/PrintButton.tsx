'use client'

import { Icon } from '@/components/article/icons'

/** Print, or save as PDF through the browser's print dialog (the article's print styles). */
export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" className="mk-action" onClick={() => window.print()}>
      <Icon name="print" />
      <span>
        {label}{' '}
        <span lang="en" dir="ltr">
          PDF
        </span>
      </span>
    </button>
  )
}
