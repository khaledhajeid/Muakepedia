'use client'

import { Noto_Sans_Arabic } from 'next/font/google'
import type { ReactNode } from 'react'

// Same face as the public site's label voice, self-hosted at build time by next/font.
// Latin text (emails, codes) falls through to system-ui.
const notoSansArabic = Noto_Sans_Arabic({
  subsets: ['arabic'],
  display: 'swap',
})

/** Points Payload's body font at Noto Sans Arabic; the generated admin layout stays untouched. */
export function FontProvider({ children }: { children: ReactNode }) {
  return (
    <>
      <style>{`:root{--font-body:${notoSansArabic.style.fontFamily},system-ui,sans-serif}`}</style>
      {children}
    </>
  )
}
