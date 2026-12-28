'use client'

import { type KeyboardEvent, useId, useRef, useState } from 'react'

import { displayVersion } from '@/editorial/versions'
import { ar } from '@/i18n/site'
import { type ArticleCitations, CITE_FORMATS, type CiteFormat } from '@/lib/cite/formats'

import { Icon } from './icons'
import { Leaf } from './Leaf'
import { useCopy } from './useCopy'

const t = ar.articleActions

/** Formats read as code: kept left to right, line by line, for reference managers. */
const CODE_FORMATS: ReadonlySet<CiteFormat> = new Set(['bibtex', 'ris'])

/**
 * The cite leaf (P3-06): the version's citation in APA 7 (the house style, chosen first),
 * Chicago, MLA, BibTeX or RIS, as tabs, with a copy button. The formats are made on the
 * server; this only shows and copies them.
 */
export function CiteLeaf({
  open,
  onClose,
  citations,
}: {
  open: boolean
  onClose: () => void
  citations: ArticleCitations
}) {
  const [format, setFormat] = useState<CiteFormat>('apa')
  const { state, copy } = useCopy()
  const base = useId()
  const tabs = useRef<Partial<Record<CiteFormat, HTMLButtonElement | null>>>({})
  const current = citations.formats[format]
  const code = CODE_FORMATS.has(format)

  const select = (next: CiteFormat) => {
    setFormat(next)
    tabs.current[next]?.focus()
  }
  // Arrow keys follow the reading direction: in RTL the next tab lies to the left.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = CITE_FORMATS.indexOf(format)
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl'
    const step =
      e.key === 'ArrowLeft' ? (rtl ? 1 : -1) : e.key === 'ArrowRight' ? (rtl ? -1 : 1) : 0
    if (step) {
      e.preventDefault()
      select(CITE_FORMATS[(i + step + CITE_FORMATS.length) % CITE_FORMATS.length]!)
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      select(CITE_FORMATS[e.key === 'Home' ? 0 : CITE_FORMATS.length - 1]!)
    }
  }

  return (
    <Leaf open={open} onClose={onClose} title={t.citeTitle}>
      <div
        role="tablist"
        aria-label={t.citeFormats}
        className="mk-cite__tabs"
        onKeyDown={onKeyDown}
      >
        {CITE_FORMATS.map((f) => (
          <button
            key={f}
            ref={(el) => {
              tabs.current[f] = el
            }}
            type="button"
            role="tab"
            id={`${base}-tab-${f}`}
            aria-selected={f === format}
            aria-controls={`${base}-panel`}
            tabIndex={f === format ? 0 : -1}
            onClick={() => setFormat(f)}
            lang="en"
            dir="ltr"
          >
            {t.formats[f]}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`${base}-panel`}
        aria-labelledby={`${base}-tab-${format}`}
        className="mk-cite__panel"
      >
        {code ? (
          <pre className="mk-cite__code" dir="ltr">
            {current.text}
          </pre>
        ) : (
          <p
            className="mk-cite__text"
            // Made on the server: citeproc's escaped HTML and our own (src/lib/cite/article.ts).
            dangerouslySetInnerHTML={{ __html: current.html ?? current.text }}
          />
        )}
        <div className="mk-cite__foot">
          <p className="mk-cite__note">
            {format === 'apa' && <strong>{t.houseStyle}. </strong>}
            {t.citeVersion(displayVersion(citations.version))}
          </p>
          <button
            type="button"
            className="mk-action"
            onClick={() => copy(current.text, code ? undefined : current.html)}
          >
            <Icon name={state === 'copied' ? 'check' : 'copy'} />
            <span>{state === 'copied' ? t.copied : t.copy}</span>
          </button>
        </div>
        {/* The button shows «تم النسخ»; this tells screen readers, and shows a failure. */}
        <p role="status" className={state === 'failed' ? 'mk-leaf__status' : 'sr-only'}>
          {state === 'copied' ? t.copied : state === 'failed' ? t.copyFailed : ''}
        </p>
      </div>
    </Leaf>
  )
}
