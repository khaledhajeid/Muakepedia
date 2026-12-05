'use client'

import { BlockNode, useBlockComponentContext } from '@payloadcms/richtext-lexical/client'
import { $getRoot, $isElementNode, type LexicalNode } from '@payloadcms/richtext-lexical/lexical'
import { useLexicalComposerContext } from '@payloadcms/richtext-lexical/lexical/react/LexicalComposerContext'
import { useLexicalEditable } from '@payloadcms/richtext-lexical/lexical/react/useLexicalEditable'
import { RenderFields, useConfig, useFormFields } from '@payloadcms/ui'
import { useEffect, useState } from 'react'

import { ar } from '../../i18n/ar'
import { FIGURE_BLOCK, figureMediaId, type FigureFields } from '../figures'
import { plainText } from '../footnotes'

const t = ar.editor.figure
const licenses = ar.media.licenses as Record<string, string>

type MediaDoc = {
  alt?: string
  caption?: string | null
  credit?: string
  license?: string
  status?: string
  url?: string
  sizes?: { thumbnail?: { url?: string | null } | null } | null
}
type Loaded = MediaDoc | 'missing'

/** Position (from 1) of the figure with this key among the body's figures. */
function $figureNumber(key: string): number {
  let count = 0
  let found = 0
  const walk = (node: LexicalNode) => {
    if (found) return
    if (node instanceof BlockNode && node.getFields().blockType === FIGURE_BLOCK) {
      count += 1
      if (node.getKey() === key) found = count
      return
    }
    if ($isElementNode(node)) node.getChildren().forEach(walk)
  }
  walk($getRoot())
  return found
}

/**
 * The figure in the body as readers will see it: the image, "الشكل N" and its caption, and
 * the credit and license from the media library. Its number follows the text as figures are
 * added, removed or moved. Its fields sit below the preview, as in Payload's own block view:
 * the block drawer keeps the "required" error a new, empty figure opened with, and refuses
 * to save once the image is chosen.
 */
export const FigurePreview = () => {
  const { BlockCollapsible, formSchema, nodeKey } = useBlockComponentContext()
  const editable = useLexicalEditable()
  const [editor] = useLexicalComposerContext()
  const { config } = useConfig()
  const fields = useFormFields(([f]) => ({
    media: f.media?.value,
    caption: f.caption?.value,
  })) as FigureFields
  const id = figureMediaId(fields)
  const [number, setNumber] = useState(0)
  const [loaded, setLoaded] = useState<{ id: string; doc: Loaded } | null>(null)

  useEffect(() => {
    if (!nodeKey) return
    const update = () => setNumber(editor.getEditorState().read(() => $figureNumber(nodeKey)))
    update()
    return editor.registerMutationListener(BlockNode, update, { skipInitialization: true })
  }, [editor, nodeKey])

  useEffect(() => {
    if (id == null) return
    let live = true
    const key = String(id)
    fetch(`${config.serverURL}${config.routes.api}/media/${encodeURIComponent(key)}?depth=0`, {
      credentials: 'include',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((doc) => live && setLoaded({ id: key, doc: doc?.id != null ? doc : 'missing' }))
      .catch(() => live && setLoaded({ id: key, doc: 'missing' }))
    return () => {
      live = false
    }
  }, [id, config.serverURL, config.routes.api])

  const doc = id != null && loaded?.id === String(id) ? loaded.doc : null
  const media = doc && doc !== 'missing' ? doc : null
  const caption = plainText(fields.caption) || media?.caption?.trim() || ''
  const src = media?.sizes?.thumbnail?.url || media?.url

  let status: string | null = null
  if (id == null) status = t.noMedia
  else if (!doc) status = t.loading
  else if (doc === 'missing') status = t.missing

  const label = (
    <div className="mk-figure__label">
      <span className="mk-figure__number">
        {t.number} {number || '•'}
      </span>
    </div>
  )

  return (
    <BlockCollapsible Label={label} className="mk-figure" editButton={false}>
      <figure className="mk-figure__body">
        <div className="mk-figure__frame">
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element -- admin preview of a stored thumbnail
            <img src={src} alt={media?.alt ?? ''} />
          ) : (
            <span className="mk-figure__empty">{status}</span>
          )}
        </div>
        <figcaption className="mk-figure__caption">
          <span className="mk-figure__caption-text">
            <strong>
              {t.number} {number || '•'}:
            </strong>{' '}
            {caption || <em className="mk-figure__muted">{t.noCaption}</em>}
          </span>
          {media ? (
            <span className="mk-figure__credit">
              {[media.credit, media.license ? licenses[media.license] : null]
                .filter(Boolean)
                .join(' · ')}
            </span>
          ) : null}
          {media?.status === 'pending' ? (
            <span className="mk-figure__pending">{t.pending}</span>
          ) : null}
        </figcaption>
      </figure>
      <div className="mk-figure__fields">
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
