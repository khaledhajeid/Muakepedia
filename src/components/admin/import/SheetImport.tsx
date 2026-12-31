'use client'

import { Button } from '@payloadcms/ui'
import { useId, useRef, useState } from 'react'

import { ar } from '@/i18n/ar'
import { type Checked, checkRows, createOne } from '@/import/api'
import { type Matched, matchColumns, type SheetKind } from '@/import/columns'
import { buildRows } from '@/import/rows'
import { readSheetFile, type Sheet } from '@/import/sheet'
import { templateFile } from '@/import/template'
import { SOURCE_TIERS } from '@/lib/csl'

import { FilePicker, fileProblem, useApi, useLeaveWarning } from './shared'

const t = ar.import.sheet
const MAX_ROWS = 500
const SHOWN = 100

type Loaded = { file: string; sheet: Sheet; matched: Matched }
type Outcome = { id?: number; error?: string }
type Run = { state: 'running' | 'done' | 'stopped'; saved: number; failed: number; total: number }

/** Rows of a sheet, checked, then saved one after another (P6-01). */
export function SheetImport({
  kind,
  onBusy,
}: {
  kind: SheetKind
  onBusy: (busy: boolean) => void
}) {
  const { api, href } = useApi()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [rows, setRows] = useState<Checked[] | null>(null)
  const [tier, setTier] = useState('')
  const [phase, setPhase] = useState<'idle' | 'reading' | 'checking'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [outcomes, setOutcomes] = useState<Record<number, Outcome>>({})
  const [run, setRun] = useState<Run | null>(null)
  const stop = useRef(false)
  const checks = useRef(0)
  const tierId = useId()
  const running = run?.state === 'running'
  useLeaveWarning(running)

  const check = async (from: Loaded, defaultTier: string) => {
    // Only the latest check counts, should the tier change while one is under way.
    const turn = ++checks.current
    setPhase('checking')
    setError(null)
    try {
      const built = buildRows(
        kind,
        from.sheet,
        from.matched,
        defaultTier ? { tier: defaultTier } : {},
      )
      const checked = await checkRows(api, kind, built)
      if (turn === checks.current) setRows(checked)
    } catch {
      if (turn === checks.current) {
        setRows(null)
        setError(t.checkFailed)
      }
    } finally {
      if (turn === checks.current) setPhase('idle')
    }
  }

  const choose = async ([file]: File[]) => {
    if (!file) return
    checks.current++
    setLoaded(null)
    setRows(null)
    setOutcomes({})
    setRun(null)
    setError(null)
    setPhase('reading')
    try {
      const sheet = await readSheetFile(await file.arrayBuffer(), file.name)
      if (sheet.rows.length > MAX_ROWS) {
        setError(t.tooMany(MAX_ROWS))
        return setPhase('idle')
      }
      const matched = matchColumns(kind, sheet.headers)
      const next = { file: file.name, sheet, matched }
      setLoaded(next)
      if (matched.missing.length) {
        setError(t.missing(matched.missing.map((c) => c.label).join('، ')))
        return setPhase('idle')
      }
      await check(next, tier)
    } catch (problem) {
      setError(fileProblem(problem))
      setPhase('idle')
    }
  }

  const ready = (rows ?? []).filter((r) => !r.problems.length && !r.existing)
  const existing = (rows ?? []).filter((r) => !r.problems.length && r.existing)
  const faulty = (rows ?? []).filter((r) => r.problems.length)

  const start = async () => {
    stop.current = false
    onBusy(true)
    const progress: Run = { state: 'running', saved: 0, failed: 0, total: ready.length }
    setRun({ ...progress })
    // One at a time: codes and addresses are given in order, and a refusal stops the rest.
    for (const row of ready) {
      if (stop.current) break
      const result = await createOne(api, kind, row.data)
      if (result.ok) progress.saved++
      else {
        progress.failed++
        if (result.stop) stop.current = true
      }
      setOutcomes((all) => ({
        ...all,
        [row.line]: result.ok ? { id: result.id } : { error: result.message },
      }))
      setRun({ ...progress })
    }
    setRun({ ...progress, state: stop.current ? 'stopped' : 'done' })
    onBusy(false)
  }

  const template = async () => {
    const url = URL.createObjectURL(await templateFile(kind))
    const link = document.createElement('a')
    link.href = url
    link.download = ar.import.template.fileName(ar.import.sheetKinds[kind])
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  // What needs attention first: refusals, then problems.
  const listed = [
    ...ready.filter((r) => outcomes[r.line]?.error),
    ...faulty,
    ...ready.filter((r) => !outcomes[r.line]?.error),
    ...existing,
  ]

  const status = (row: Checked) => {
    const outcome = outcomes[row.line]
    if (outcome?.error) return <span className="mk-import__error">{outcome.error}</span>
    if (outcome?.id != null) return <Opened label={t.created} href={href(kind, outcome.id)} />
    if (row.problems.length) {
      return <span className="mk-import__error">{[...new Set(row.problems)].join(' ')}</span>
    }
    if (row.existing) return <Opened label={t.existing} href={href(kind, row.existing.id)} />
    return t.ready
  }

  const message = () => {
    if (phase === 'reading') return ar.import.reading
    if (phase === 'checking') return t.checking
    if (!run) return null
    if (running) return t.progress(run.saved, run.total)
    return [
      run.state === 'done' ? t.done(run.saved) : t.stopped(run.saved, run.total),
      ...(run.failed ? [t.failed(run.failed)] : []),
      ...(run.failed || faulty.length || run.state === 'stopped' ? [t.again] : []),
    ].join(' ')
  }

  return (
    <section className="mk-import__section">
      <p className="mk-import__hint">
        {t.hint}
        {kind === 'articles' && ` ${t.articlesHint}`}
        {kind === 'references' && ` ${t.referencesHint}`}
      </p>
      <div className="mk-import__actions">
        <FilePicker
          label={t.choose}
          accept=".xlsx,.csv,text/csv"
          disabled={phase !== 'idle' || running}
          onFiles={(files) => void choose(files)}
        />
        <Button buttonStyle="secondary" size="medium" onClick={() => void template()}>
          {t.template}
        </Button>
      </div>
      {loaded && (
        <p className="mk-import__file">
          <bdi>{loaded.file}</bdi>
        </p>
      )}
      {loaded && loaded.matched.ignored.length > 0 && (
        <p className="mk-import__hint">{t.ignored(loaded.matched.ignored.join('، '))}</p>
      )}
      {kind === 'references' && loaded && !loaded.matched.missing.length && !run && (
        <p className="mk-import__choice">
          <label htmlFor={tierId}>{t.tier}</label>
          <select
            id={tierId}
            value={tier}
            onChange={(event) => {
              setTier(event.target.value)
              void check(loaded, event.target.value)
            }}
          >
            <option value="">{t.tierNone}</option>
            {SOURCE_TIERS.map((value) => (
              <option key={value} value={value}>
                {ar.references.tiers[value]}
              </option>
            ))}
          </select>
        </p>
      )}
      {error && (
        <p className="mk-import__error" role="alert">
          {error}
        </p>
      )}
      {error === t.checkFailed && loaded && (
        <Button buttonStyle="secondary" size="small" onClick={() => void check(loaded, tier)}>
          {t.retry}
        </Button>
      )}
      <p className="mk-import__status" role="status">
        {message()}
      </p>
      {rows && (
        <>
          <dl className="mk-import__facts" aria-label={t.summary}>
            {(
              [
                ...(run
                  ? ([
                      [t.created, run.saved],
                      [t.refused, run.failed],
                    ] as const)
                  : []),
                [t.ready, ready.length - (run ? run.saved + run.failed : 0)],
                [t.existing, existing.length],
                [t.problems, faulty.length],
              ] as const
            ).map(([label, count]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{count}</dd>
              </div>
            ))}
          </dl>
          <div className="mk-import__actions">
            {running ? (
              <Button
                buttonStyle="secondary"
                size="medium"
                onClick={() => {
                  stop.current = true
                }}
              >
                {t.stop}
              </Button>
            ) : (
              !run &&
              (ready.length > 0 ? (
                <Button
                  buttonStyle="primary"
                  size="medium"
                  disabled={phase !== 'idle'}
                  onClick={() => void start()}
                >
                  {t.start(ready.length)}
                </Button>
              ) : (
                <p>{t.nothing}</p>
              ))
            )}
          </div>
          <div className="mk-import__scroll" tabIndex={0} role="region" aria-label={t.summary}>
            <table className="mk-import__table">
              <thead>
                <tr>
                  <th scope="col">{t.line}</th>
                  <th scope="col">{t.name}</th>
                  <th scope="col">{t.status}</th>
                </tr>
              </thead>
              <tbody>
                {listed.slice(0, SHOWN).map((row) => (
                  <tr key={row.line}>
                    <td>{row.line}</td>
                    <td>
                      <bdi>{row.name}</bdi>
                    </td>
                    <td>{status(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {listed.length > SHOWN && (
            <p className="mk-import__hint">{t.showing(SHOWN, listed.length)}</p>
          )}
        </>
      )}
    </section>
  )
}

const Opened = ({ label, href }: { label: string; href: string }) => (
  <>
    {label}{' '}
    <a href={href} target="_blank" rel="noreferrer">
      {t.open}
    </a>
  </>
)
