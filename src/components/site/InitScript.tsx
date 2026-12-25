'use client'

import { useLayoutEffect } from 'react'

import { CONTRASTS, READING_STORAGE, TEXT_SIZES } from './reading'
import { THEME_COLORS, THEME_STORAGE_KEY, applyTheme } from './theme'

/** Puts the reader's stored theme and reading settings back on <html>. */
export function applyStoredSettings(): void {
  try {
    const theme = localStorage.getItem(THEME_STORAGE_KEY)
    if (theme === 'light' || theme === 'dark') applyTheme(theme, THEME_COLORS)
    const root = document.documentElement
    const size = localStorage.getItem(READING_STORAGE.textSize)
    if (size && size !== 'normal' && (TEXT_SIZES as readonly string[]).includes(size)) {
      root.dataset.textSize = size
    }
    const contrast = localStorage.getItem(READING_STORAGE.contrast)
    if (contrast && (CONTRASTS as readonly string[]).includes(contrast)) {
      root.dataset.contrast = contrast
    }
  } catch {
    // Storage unavailable (private mode): the page keeps its defaults.
  }
}

/**
 * The inline script that applies the reader's theme and reading settings before first
 * paint. The server HTML carries it as JavaScript, so the browser runs it while parsing
 * <head>.
 *
 * React sometimes renders the root layout in the browser instead (a not-found page shown
 * on the client). It then rebuilds <html> without the attributes the script set, and a
 * script it creates never runs (React warns about one). So in the browser the tag is
 * marked `text/plain`, a data block React accepts silently, and the settings are put
 * back before paint. On a normal page load that only repeats what the script did.
 */
export function InitScript({ code }: { code: string }) {
  useLayoutEffect(applyStoredSettings, [])
  return (
    <script
      suppressHydrationWarning
      type={typeof window === 'undefined' ? undefined : 'text/plain'}
      dangerouslySetInnerHTML={{ __html: code }}
    />
  )
}
