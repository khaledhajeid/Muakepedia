'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from 'react'

import { ar } from '@/i18n/site'
import { queryTerms } from '@/search/highlight'
import type { Suggestion } from '@/search/query'

import { Highlighted } from './Highlighted'

/** The suggestions route (src/app/(frontend)/search/suggest/route.ts). */
export const SUGGEST_PATH = '/search/suggest'

/** A path on this site (`/…`, not `//host`): the only kind of address a suggestion may link to. */
const SITE_PATH = /^\/(?!\/)[^\s\\]*$/

/** The suggestions in a response that are well-formed, with a same-site address. */
function safeHits(data: unknown): Suggestion[] {
  const hits = (data as { hits?: unknown } | null)?.hits
  if (!Array.isArray(hits)) return []
  return hits.filter(
    (h): h is Suggestion =>
      typeof h?.href === 'string' && SITE_PATH.test(h.href) && typeof h.title === 'string',
  )
}

/** The address as a path on this site, whatever came back: a fixed `/`, then the rest. */
const sitePath = (href: string): string => `/${href.replace(/^[/\\]+/, '')}`

const MIN_CHARS = 2
const DEBOUNCE_MS = 150

/**
 * The search field's input with suggestions as the reader types (P3-13): an ARIA 1.2
 * combobox over a listbox of entries, the last option «all results». Arrows move through the
 * options, Enter opens one (or submits the form), Escape closes the list. The list is a
 * summoned leaf under the field's baseline (the Printed-Leaf Rule). Without script it is the
 * plain field of a GET form.
 */
export function SearchField({
  id,
  defaultValue,
  placeholder,
  compact,
}: {
  id: string
  defaultValue?: string
  placeholder: string
  compact: boolean
}) {
  const router = useRouter()
  const listId = `${useId()}-list`
  const [value, setValue] = useState(defaultValue ?? '')
  const [edited, setEdited] = useState(false)
  // The latest answer and the words it was for; while the next loads, it stays rather than
  // flicker away. Repeats are answered by the CDN (the route's `s-maxage`).
  const [latest, setLatest] = useState<{ for: string; hits: Suggestion[] }>({ for: '', hits: [] })
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const input = useRef<HTMLInputElement>(null)

  const query = value.trim()
  const terms = useMemo(() => queryTerms(query), [query])
  const hits = edited && query.length >= MIN_CHARS ? latest.hits : []

  useEffect(() => {
    if (!edited || query.length < MIN_CHARS || latest.for === query) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      fetch(`${SUGGEST_PATH}?q=${encodeURIComponent(query)}`, { signal: controller.signal })
        .then((res) => (res.ok ? res.json() : { hits: [] }))
        .then((data: unknown) => {
          setLatest({ for: query, hits: safeHits(data) })
        })
        .catch(() => {
          // Aborted by the next keystroke, or offline: the form still submits.
        })
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, edited, latest.for])

  const expanded = open && hits.length > 0
  // The options, then «all results», which submits the form.
  const count = hits.length + 1
  const optionId = (i: number) => `${listId}-${i}`

  const close = () => {
    setOpen(false)
    setActive(-1)
  }

  const go = (hit: Suggestion) => {
    close()
    router.push(sitePath(hit.href))
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case 'ArrowDown':
        if (!hits.length) return
        event.preventDefault()
        if (!expanded) {
          setOpen(true)
          setActive(0)
        } else setActive((i) => (i + 1) % count)
        return
      case 'ArrowUp':
        if (!expanded) return
        event.preventDefault()
        setActive((i) => (i <= 0 ? count - 1 : i - 1))
        return
      case 'Enter':
        if (expanded && active >= 0 && active < hits.length) {
          event.preventDefault()
          go(hits[active])
        } else close()
        return
      case 'Escape':
        if (!expanded) return
        // The list closes; the field keeps its words (a search field clears on Escape).
        event.preventDefault()
        close()
        return
    }
  }

  return (
    <>
      <input
        ref={input}
        id={id}
        name="q"
        type="search"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
        value={value}
        onChange={(event) => {
          setValue(event.target.value)
          setEdited(true)
          setOpen(true)
          setActive(-1)
        }}
        onKeyDown={onKeyDown}
        onFocus={() => setOpen(true)}
        onBlur={close}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="search"
        maxLength={200}
        className={`min-w-0 flex-1 bg-transparent text-ink placeholder:text-ink-muted focus:outline-none focus-visible:outline-none ${compact ? 'py-1 text-base' : 'py-2 text-xl'}`}
      />
      <ul
        id={listId}
        role="listbox"
        aria-label={ar.search.suggestions}
        hidden={!expanded}
        // Pressing an option must not blur the field before the click lands.
        onMouseDown={(event) => event.preventDefault()}
        className={`absolute top-full z-30 mt-0.5 border-b border-rule bg-paper ${compact ? 'border-t border-t-rule-strong -end-4 w-[26rem] max-w-[calc(100vw-1.5rem)] px-4 pb-1' : 'inset-x-0'}`}
      >
        {hits.map((hit, i) => (
          // The link itself is the option: an option may hold no control of its own.
          <li
            key={hit.href}
            role="presentation"
            onMouseEnter={() => setActive(i)}
            className="group border-b border-rule"
          >
            <Link
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              href={sitePath(hit.href)}
              tabIndex={-1}
              onClick={close}
              className={`flex items-baseline justify-between gap-4 py-2.5 text-ink no-underline ${i === active ? 'text-rubric' : ''}`}
            >
              <span
                className={`min-w-0 text-lg ${i === active ? 'underline decoration-rule-strong underline-offset-[0.35em]' : ''}`}
              >
                <Highlighted text={hit.title} terms={terms} />
              </span>
              <span className="shrink-0 font-label text-xs text-ink-muted">
                {ar.search.kinds[hit.kind]}
              </span>
            </Link>
          </li>
        ))}
        <li
          id={optionId(hits.length)}
          role="option"
          aria-selected={active === hits.length}
          onMouseEnter={() => setActive(hits.length)}
          onClick={() => {
            close()
            input.current?.form?.requestSubmit()
          }}
          className={`flex min-h-11 cursor-pointer items-center font-label text-sm text-rubric ${active === hits.length ? 'underline decoration-rule-strong underline-offset-[0.35em]' : ''}`}
        >
          {ar.search.allResults(query)}
        </li>
      </ul>
      <p className="sr-only" aria-live="polite">
        {expanded ? ar.search.suggestionsCount(hits.length) : ''}
      </p>
    </>
  )
}
