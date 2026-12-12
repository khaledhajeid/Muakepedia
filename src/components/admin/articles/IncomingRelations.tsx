'use client'

import { useConfig, useDocumentInfo } from '@payloadcms/ui'
import { useEffect, useState } from 'react'

import { ownRows, relativeTo, type RelationType } from '@/editorial/relations'
import { ar } from '@/i18n/ar'
import type { Article } from '@/payload-types'

const t = ar.relations

type Linking = Pick<Article, 'id' | 'code' | 'titleAr' | 'relations'>
type Incoming = { id: number; code: string | null; title: string; type: RelationType }

/**
 * The links published articles make to this one (P2-24), as this article sees them: they
 * show on its page without being listed here, and are changed from the other article.
 * Read with the editor's own access, from the live rows (published versions).
 */
export function IncomingRelations() {
  const { id, lastUpdateTime } = useDocumentInfo()
  const {
    config: {
      routes: { admin, api },
      serverURL,
    },
  } = useConfig()
  const [items, setItems] = useState<Incoming[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!id) return
    const params = new URLSearchParams({
      'where[and][0][relations.article][equals]': String(id),
      'where[and][1][_status][equals]': 'published',
      'where[and][2][archived][not_equals]': 'true',
      'where[and][3][or][0][stage][not_equals]': 'withdrawn',
      'where[and][3][or][1][stage][exists]': 'false',
      depth: '0',
      limit: '100',
      'select[code]': 'true',
      'select[titleAr]': 'true',
      'select[relations]': 'true',
    })
    const controller = new AbortController()
    fetch(`${serverURL}${api}/articles?${params}`, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error()
        const { docs } = (await res.json()) as { docs: Linking[] }
        const here = Number(id)
        setItems(
          docs.flatMap((doc) =>
            ownRows(doc.id, doc.relations).flatMap((row) => {
              const rel = relativeTo(row, here)
              return rel && row.to === here
                ? [{ id: doc.id, code: doc.code ?? null, title: doc.titleAr, type: rel.type }]
                : []
            }),
          ),
        )
        setFailed(false)
      })
      .catch((err: unknown) => {
        if ((err as Error)?.name !== 'AbortError') setFailed(true)
      })
    return () => controller.abort()
  }, [id, lastUpdateTime, api, serverURL])

  return (
    <section className="field-type mk-incoming" aria-labelledby="mk-incoming-title">
      <h4 id="mk-incoming-title" className="mk-incoming__title">
        {t.incoming}
      </h4>
      <p className="field-description">{t.incomingHint}</p>
      {!id ? (
        <p className="field-description">{t.incomingUnsaved}</p>
      ) : failed ? (
        <p className="field-description" role="alert">
          {t.incomingFailed}
        </p>
      ) : items && !items.length ? (
        <p className="field-description">{t.incomingNone}</p>
      ) : items ? (
        <ul className="mk-incoming__list">
          {items.map((item) => (
            <li key={item.id} className="mk-incoming__item">
              <span className="mk-incoming__type">{t.types[item.type]}</span>
              <a href={`${admin}/collections/articles/${item.id}`}>
                {item.code ? <bdi className="mk-incoming__code">{item.code}</bdi> : null}{' '}
                {item.title}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
