'use client'

import type { ReactNode } from 'react'

import '@/fonts/fonts.css'

/** Points Payload's body font at Noto Sans Arabic; the generated admin layout stays untouched. */
export function FontProvider({ children }: { children: ReactNode }) {
  return (
    <>
      <style>{`:root{--font-body:'Noto Sans Arabic',system-ui,sans-serif}`}</style>
      {children}
    </>
  )
}
