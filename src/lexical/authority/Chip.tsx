'use client'

import { useInlineBlockComponentContext } from '@payloadcms/richtext-lexical/client'
import { useLexicalEditable } from '@payloadcms/richtext-lexical/lexical/react/useLexicalEditable'
import { useFormFields } from '@payloadcms/ui'

import { ar } from '../../i18n/ar'
import { AUTHORITY_SPECS, authorityLink, isAuthority } from '../authorities'

const t = ar.editor.authority

/**
 * An authority identifier in the body, as readers will see it: "MeSH: D009369", linked to the
 * record so the editor can check it is the right term. An identifier of the wrong shape shows
 * as typed, marked; then Payload's edit and remove buttons.
 */
export const AuthorityChip = () => {
  const { EditButton, InlineBlockContainer, RemoveButton } = useInlineBlockComponentContext()
  const editable = useLexicalEditable()
  const { authority, identifier } = useFormFields(([f]) => ({
    authority: f.authority?.value,
    identifier: f.identifier?.value,
  }))
  const typed = typeof identifier === 'string' ? identifier.trim() : ''
  const link = authorityLink(authority, typed)
  const name = isAuthority(authority) ? AUTHORITY_SPECS[authority].name : ''
  if (!InlineBlockContainer) return null

  return (
    <InlineBlockContainer>
      {!typed ? (
        <span className="mk-authority mk-authority--muted">{t.emptyPreview}</span>
      ) : link ? (
        <a
          className="mk-authority"
          dir="ltr"
          href={link.url}
          rel="noopener noreferrer"
          target="_blank"
          title={t.authorities[link.authority]}
        >
          {link.name}: {link.id}
        </a>
      ) : (
        <span className="mk-authority mk-authority--error" dir="ltr" title={t.errors.identifier}>
          {name ? `${name}: ${typed}` : typed}
        </span>
      )}
      {editable && EditButton && RemoveButton ? (
        <div className="LexicalEditorTheme__inlineBlock__actions">
          <EditButton />
          <RemoveButton />
        </div>
      ) : null}
    </InlineBlockContainer>
  )
}
