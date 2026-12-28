'use client'

import { useEffect, useRef } from 'react'

/*
 * Cloudflare Turnstile, rendered explicitly (P4-01). The script loads only when a reader opens
 * the feedback leaf, never with the page, so readers who send nothing never contact Cloudflare.
 * The widget speaks Arabic and follows the reading theme; a token is good once, so the leaf
 * bumps `resetKey` after every attempt to get a fresh one.
 */

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string
  reset: (id: string) => void
  remove: (id: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
let loading: Promise<TurnstileApi> | null = null

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT
    script.async = true
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile'))
    script.onerror = () => {
      loading = null
      script.remove()
      reject(new Error('turnstile'))
    }
    document.head.appendChild(script)
  })
  return loading
}

const theme = () => {
  const explicit = document.documentElement.dataset.theme
  return explicit === 'dark' || explicit === 'light' ? explicit : 'auto'
}

export function Turnstile({
  siteKey,
  action,
  label,
  resetKey,
  onToken,
  onUnavailable,
  className = 'mk-suggest__verify',
}: {
  siteKey: string
  action: string
  /** Names the region the widget sits in. */
  label: string
  /** Changing it asks for a fresh token. */
  resetKey: number
  /** A token, or null when the last one expired or failed. */
  onToken: (token: string | null) => void
  /** The script could not load (offline, blocked). */
  onUnavailable: () => void
  /** The box's class; the leaves' by default. */
  className?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const widget = useRef<string | null>(null)
  const callbacks = useRef({ onToken, onUnavailable })
  useEffect(() => {
    callbacks.current = { onToken, onUnavailable }
  })

  useEffect(() => {
    let cancelled = false
    loadTurnstile().then(
      (api) => {
        if (cancelled || !box.current) return
        widget.current = api.render(box.current, {
          sitekey: siteKey,
          action,
          language: 'ar',
          theme: theme(),
          size: 'flexible',
          callback: (token: string) => callbacks.current.onToken(token),
          'expired-callback': () => callbacks.current.onToken(null),
          'error-callback': () => callbacks.current.onToken(null),
        })
      },
      () => {
        if (!cancelled) callbacks.current.onUnavailable()
      },
    )
    return () => {
      cancelled = true
      if (widget.current) window.turnstile?.remove(widget.current)
      widget.current = null
    }
  }, [siteKey, action])

  useEffect(() => {
    if (resetKey > 0 && widget.current) {
      callbacks.current.onToken(null)
      window.turnstile?.reset(widget.current)
    }
  }, [resetKey])

  return <div ref={box} role="group" aria-label={label} className={className} />
}
