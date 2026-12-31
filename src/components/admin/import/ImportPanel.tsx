'use client'

import { useId, useState } from 'react'

import { ar } from '@/i18n/ar'
import { SHEET_KINDS } from '@/import/columns'

import { SheetImport } from './SheetImport'
import { WordImport } from './WordImport'

const t = ar.import
const KINDS = ['word', ...SHEET_KINDS] as const
type Kind = (typeof KINDS)[number]

/** What to import, then the steps for it. The choice is held while something is being saved. */
export function ImportPanel() {
  const [kind, setKind] = useState<Kind>('word')
  const [busy, setBusy] = useState(false)
  const name = useId()
  return (
    <>
      <fieldset className="mk-import__kinds" disabled={busy}>
        <legend>{t.what}</legend>
        {KINDS.map((k) => (
          <label key={k}>
            <input
              type="radio"
              name={name}
              value={k}
              checked={kind === k}
              onChange={() => setKind(k)}
            />
            {t.kinds[k]}
          </label>
        ))}
      </fieldset>
      {kind === 'word' ? (
        <WordImport onBusy={setBusy} />
      ) : (
        <SheetImport key={kind} kind={kind} onBusy={setBusy} />
      )}
    </>
  )
}
