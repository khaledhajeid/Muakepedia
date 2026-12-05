'use client'

import { useBlockComponentContext } from '@payloadcms/richtext-lexical/client'
import { useLexicalEditable } from '@payloadcms/richtext-lexical/lexical/react/useLexicalEditable'
import { RenderFields, useConfig, useFormFields } from '@payloadcms/ui'
import { useEffect, useState } from 'react'

import { ar } from '../../i18n/ar'
import { GALLERY_MAX_IMAGES, mediaIds } from '../galleries'

const t = ar.editor.gallery
const licenses = ar.media.licenses as Record<string, string>

type MediaDoc = {
  id: number | string
  alt?: string
  credit?: string
  license?: string
  status?: string
  url?: string
  sizes?: { thumbnail?: { url?: string | null } | null } | null
}

/**
 * A gallery in the body: its images in order, each with its credit and license from the media
 * library, and a warning while any awaits approval; then its fields in place (see
 * figure/Preview.tsx).
 */
export const GalleryPreview = () => {
  const { BlockCollapsible, formSchema } = useBlockComponentContext()
  const editable = useLexicalEditable()
  const { config } = useConfig()
  const images = useFormFields(([f]) => f.images?.value)
  const ids = mediaIds(images).slice(0, GALLERY_MAX_IMAGES).map(String)
  const key = ids.join(',')
  const [loaded, setLoaded] = useState<{ key: string; docs: Map<string, MediaDoc> } | null>(null)

  useEffect(() => {
    if (!key) return
    let live = true
    const query = `where[id][in]=${encodeURIComponent(key)}&depth=0&limit=${GALLERY_MAX_IMAGES}`
    fetch(`${config.serverURL}${config.routes.api}/media?${query}`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { docs?: MediaDoc[] } | null) => {
        if (!live) return
        setLoaded({ key, docs: new Map((body?.docs ?? []).map((d) => [String(d.id), d])) })
      })
      .catch(() => live && setLoaded({ key, docs: new Map() }))
    return () => {
      live = false
    }
  }, [key, config.serverURL, config.routes.api])

  const docs = loaded?.key === key ? loaded.docs : null
  const pending = docs ? [...docs.values()].some((d) => d.status === 'pending') : false

  return (
    <BlockCollapsible
      Label={
        <span className="mk-gallery__label">
          <span className="mk-gallery__kind">{t.singular}</span>
          {ids.length ? (
            <span className="mk-gallery__count">
              {ids.length} {t.count}
            </span>
          ) : null}
        </span>
      }
      className="mk-gallery"
      editButton={false}
    >
      <div className="mk-gallery__body">
        {!ids.length ? (
          <p className="mk-gallery__muted">{t.noImages}</p>
        ) : (
          <ul className="mk-gallery__grid">
            {ids.map((id) => {
              const doc = docs?.get(id)
              const src = doc?.sizes?.thumbnail?.url || doc?.url
              return (
                <li className="mk-gallery__item" key={id}>
                  <div className="mk-gallery__frame">
                    {src ? (
                      // eslint-disable-next-line @next/next/no-img-element -- admin preview of a stored thumbnail
                      <img src={src} alt={doc?.alt ?? ''} />
                    ) : (
                      <span className="mk-gallery__muted">{docs ? t.missing : t.loading}</span>
                    )}
                  </div>
                  {doc ? (
                    <span className="mk-gallery__credit">
                      {[doc.credit, doc.license ? licenses[doc.license] : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
        {pending ? <p className="mk-gallery__pending">{t.pending}</p> : null}
      </div>
      <div className="mk-gallery__fields">
        <RenderFields
          fields={formSchema}
          forceRender
          parentIndexPath=""
          parentPath=""
          parentSchemaPath=""
          permissions
          readOnly={!editable}
        />
      </div>
    </BlockCollapsible>
  )
}
