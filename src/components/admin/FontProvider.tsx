'use client'

import type { ReactNode } from 'react'

import '@/fonts/fonts.css'

/** Points Payload's body font at the identity's text face; the generated admin layout stays untouched. */
export function FontProvider({ children }: { children: ReactNode }) {
  return (
    <>
      <style>{`:root{--font-body:'IBM Plex Sans Arabic','Noto Sans Arabic',system-ui,sans-serif}`}</style>
      {children}
    </>
  )
}
