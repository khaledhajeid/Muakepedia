'use client'

import { useBlockComponentContext } from '@payloadcms/richtext-lexical/client'
import { useLexicalEditable } from '@payloadcms/richtext-lexical/lexical/react/useLexicalEditable'
import { RenderFields, useFormFields } from '@payloadcms/ui'

import { ar } from '../../i18n/ar'
import { parseVideoUrl } from '../video'

const t = ar.editor.video

/**
 * A video in the body: the player (from the address rebuilt by `parseVideoUrl`, never the
 * pasted text), its title and credit; then its fields in place (see figure/Preview.tsx). The
 * player loads only when the address is one we embed.
 */
export const VideoPreview = () => {
  const { BlockCollapsible, formSchema } = useBlockComponentContext()
  const editable = useLexicalEditable()
  const { url, title, credit } = useFormFields(([f]) => ({
    url: f.url?.value,
    title: f.title?.value,
    credit: f.credit?.value,
  }))
  const video = parseVideoUrl(url)
  const name = typeof title === 'string' ? title.trim() : ''
  const source = typeof credit === 'string' ? credit.trim() : ''
  const typed = typeof url === 'string' && url.trim() !== ''

  return (
    <BlockCollapsible
      Label={
        <span className="mk-video__label">
          <span className="mk-video__kind">{t.singular}</span>
          {video ? <span className="mk-video__provider">{t.providers[video.provider]}</span> : null}
        </span>
      }
      className="mk-video"
      editButton={false}
    >
      <figure className="mk-video__body">
        <div className="mk-video__frame">
          {video ? (
            <iframe
              allow="encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
              src={video.embedUrl}
              title={name || t.singular}
            />
          ) : (
            <span className={typed ? 'mk-video__error' : 'mk-video__empty'}>
              {typed ? t.errors.url : t.noUrl}
            </span>
          )}
        </div>
        <figcaption className="mk-video__caption">
          {name ? <strong>{name}</strong> : <em className="mk-video__muted">{t.noTitle}</em>}
          {source ? <span className="mk-video__credit">{source}</span> : null}
        </figcaption>
      </figure>
      <div className="mk-video__fields">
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
