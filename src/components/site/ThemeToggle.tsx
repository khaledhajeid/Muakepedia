'use client'

import { useEffect, useSyncExternalStore } from 'react'

import { ar } from '@/i18n/site'

import { THEME_COLORS, THEME_STORAGE_KEY, applyTheme } from './theme'

function isDark(): boolean {
  const explicit = document.documentElement.dataset.theme
  if (explicit === 'dark') return true
  if (explicit === 'light') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

function subscribe(onChange: () => void) {
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributeFilter: ['data-theme'] })
  media.addEventListener('change', onChange)
  return () => {
    observer.disconnect()
    media.removeEventListener('change', onChange)
  }
}

/** Light/dark reading theme switch; the choice persists in localStorage. */
export function ThemeToggle({ labelled = false }: { labelled?: boolean }) {
  const dark = useSyncExternalStore(subscribe, isDark, () => false)

  // Metas rendered after the init script ran (streamed or hoisted) still need the explicit choice.
  useEffect(() => {
    const explicit = document.documentElement.dataset.theme
    if (explicit === 'light' || explicit === 'dark') applyTheme(explicit, THEME_COLORS)
  }, [])

  function toggle() {
    const next = isDark() ? 'light' : 'dark'
    applyTheme(next, THEME_COLORS)
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next)
    } catch {
      // Storage unavailable (private mode): the choice lasts for this page only.
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={dark}
      aria-label={labelled ? undefined : ar.theme.darkMode}
      className={
        labelled
          ? 'flex min-h-11 w-full cursor-pointer items-center gap-3 py-3 text-base text-ink transition-colors duration-150 hover:text-rubric'
          : 'grid size-11 cursor-pointer place-items-center rounded-full text-ink transition-colors duration-150 hover:bg-rubric/8 hover:text-rubric'
      }
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="theme-light-only size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" />
      </svg>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="theme-dark-only size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
      </svg>
      {labelled && ar.theme.darkMode}
    </button>
  )
}
