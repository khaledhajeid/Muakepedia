'use client'

import { Button, TextInput } from '@payloadcms/ui'
import { type ChangeEvent, useState } from 'react'

import { ar } from '@/i18n/ar'
import { articlesTitled, createOne } from '@/import/api'
import type { ImportCounts, ImportedArticle } from '@/import/toLexical'
import { readWord } from '@/import/word'
import { normalizeArabic } from '@/lib/arabicNormalize'

import { FilePicker, fileProblem, useApi, useLeaveWarning } from './shared'

const t = ar.import.word
const MAX_FILES = 20
const DOCX = '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document'

type Item = {
  key: string
  file: string
  problem?: string
  article?: ImportedArticle
  title: string
  existing?: number
  status: 'read' | 'saving' | 'saved'
  error?: string
  id?: number
}

let seq = 0

/** What the draft will still need, worst first. */
function warnings(c: ImportCounts): string[] {
  const w = t.warnings
  return [
    ...(c.equations ? [w.equations(c.equations)] : []),
    ...(c.images ? [w.images(c.images)] : []),
    ...(c.untitledTables ? [w.untitledTables(c.untitledTables)] : []),
    ...(c.largeTables ? [w.largeTables(c.largeTables)] : []),
    ...(c.longFootnotes ? [w.longFootnotes(c.longFootnotes)] : []),
    ...(c.footnotes ? [w.footnotes] : []),
    ...(c.sourceList ? [w.sourceList] : []),
    ...(c.headings ? [] : [w.noHeadings]),
  ]
}

/** Word files, each read into an article the editor checks and saves as a draft (P6-01). */
export function WordImport({ onBusy }: { onBusy: (busy: boolean) => void }) {
  const { api, href } = useApi()
  const [items, setItems] = useState<Item[]>([])
  const [reading, setReading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  useLeaveWarning(saving)

  const patch = (key: string, change: Partial<Item>) =>
    setItems((all) => all.map((x) => (x.key === key ? { ...x, ...change } : x)))

  /** Which of these titles the encyclopedia has. Only a warning: failing to ask blocks nothing. */
  const lookUp = async (read: Item[]) => {
    const titles = read.filter((x) => x.article).map((x) => x.title)
    const found = await articlesTitled(api, titles).catch(() => null)
    return read.map((x) => ({ ...x, existing: found?.get(normalizeArabic(x.title))?.id }))
  }

  const choose = async (files: File[]) => {
    setNotice(null)
    if (files.length > MAX_FILES) return setNotice(t.tooMany(MAX_FILES))
    setReading(true)
    const read: Item[] = []
    for (const file of files) {
      const item: Item = { key: `w${++seq}`, file: file.name, title: '', status: 'read' }
      try {
        const article = await readWord(await file.arrayBuffer(), file.name)
        read.push({ ...item, article, title: article.title })
      } catch (error) {
        read.push({ ...item, problem: fileProblem(error) })
      }
    }
    const checked = await lookUp(read)
    setItems((all) => [...all, ...checked])
    setReading(false)
  }

  const save = async (chosen: Item[]) => {
    setSaving(true)
    onBusy(true)
    for (const item of chosen) {
      const titleAr = item.title.trim()
      if (!titleAr) {
        patch(item.key, { error: t.titleRequired })
        continue
      }
      patch(item.key, { status: 'saving', error: undefined })
      const result = await createOne(api, 'articles', { titleAr, body: item.article!.body })
      if (result.ok) patch(item.key, { status: 'saved', id: result.id })
      else {
        patch(item.key, { status: 'read', error: result.message })
        if (result.stop) break
      }
    }
    setSaving(false)
    onBusy(false)
  }

  // «Save all» leaves out titles already in the encyclopedia: those are saved one by one.
  const waiting = items.filter((x) => x.article && x.status === 'read' && x.existing == null)

  return (
    <section className="mk-import__section">
      <p className="mk-import__hint">{t.hint}</p>
      <div className="mk-import__actions">
        <FilePicker
          label={t.choose}
          accept={DOCX}
          multiple
          disabled={reading || saving}
          onFiles={(files) => void choose(files)}
        />
        {waiting.length > 1 && (
          <Button
            buttonStyle="secondary"
            size="medium"
            disabled={saving || reading}
            onClick={() => void save(waiting)}
          >
            {t.saveAll(waiting.length)}
          </Button>
        )}
      </div>
      <p className="mk-import__status" role="status">
        {reading ? ar.import.reading : notice}
      </p>
      {items.length > 0 && (
        <ul className="mk-import__files" role="list">
          {items.map((item) => (
            <li key={item.key}>
              <p className="mk-import__file">
                <bdi>{item.file}</bdi>
              </p>
              {item.problem && <p className="mk-import__error">{item.problem}</p>}
              {item.article && (
                <>
                  <TextInput
                    path={`import-title-${item.key}`}
                    label={t.articleTitle}
                    required
                    value={item.title}
                    readOnly={item.status !== 'read'}
                    onChange={(e: ChangeEvent<HTMLInputElement>) =>
                      patch(item.key, {
                        title: e.target.value,
                        error: undefined,
                        existing: undefined,
                      })
                    }
                  />
                  <dl className="mk-import__facts">
                    {(['words', 'headings', 'tables', 'footnotes'] as const).map((fact) => (
                      <div key={fact}>
                        <dt>{t.facts[fact]}</dt>
                        <dd>{item.article!.counts[fact]}</dd>
                      </div>
                    ))}
                  </dl>
                  {warnings(item.article.counts).length > 0 && (
                    <div className="mk-import__after">
                      <p>{t.after}</p>
                      <ul>
                        {warnings(item.article.counts).map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
              <div className="mk-import__result" role="status">
                {item.error && <p className="mk-import__error">{item.error}</p>}
                {item.status === 'saving' && <p>{t.saving}</p>}
                {item.status === 'saved' && (
                  <p>
                    {t.saved}{' '}
                    <a href={href('articles', item.id!)} target="_blank" rel="noreferrer">
                      {t.open}
                    </a>
                  </p>
                )}
                {item.existing != null && item.status === 'read' && (
                  <p>
                    {t.existing}{' '}
                    <a href={href('articles', item.existing)} target="_blank" rel="noreferrer">
                      {t.openExisting}
                    </a>
                  </p>
                )}
              </div>
              {item.status === 'read' && (
                <div className="mk-import__actions">
                  {item.article && (
                    <Button
                      buttonStyle="secondary"
                      size="small"
                      disabled={saving}
                      onClick={() => void save([item])}
                    >
                      {t.save}
                    </Button>
                  )}
                  <Button
                    buttonStyle="transparent"
                    size="small"
                    disabled={saving}
                    onClick={() => setItems((all) => all.filter((x) => x.key !== item.key))}
                  >
                    {t.remove}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
