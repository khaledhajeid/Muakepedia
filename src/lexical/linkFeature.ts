import { LinkFeature } from '@payloadcms/richtext-lexical'
import type { Field, PayloadRequest } from 'payload'

import { ar } from '../i18n/ar'
import { isSafeLinkUrl } from './linkUrl'

type Sibling = { siblingData?: { linkType?: string } }

/** The article id an internal link points to, whether stored bare or populated. */
export function linkedArticleId(value: unknown): number | string | null {
  if (!value || typeof value !== 'object') return null
  const { relationTo, value: target } = value as { relationTo?: unknown; value?: unknown }
  if (relationTo !== 'articles') return null
  const id = target && typeof target === 'object' ? (target as { id?: unknown }).id : target
  return typeof id === 'number' || (typeof id === 'string' && id !== '') ? id : null
}

/**
 * A link's URL must pass `isSafeLinkUrl`, on the server too (internal links store no URL), and
 * an internal link must point to an article that exists (P2-07): Payload's own check only
 * looks at the id's type.
 */
const withServerChecks = (fields: Field[]): Field[] =>
  fields.map((field) => {
    if (!('name' in field)) return field
    if (field.name === 'url' && field.type === 'text') {
      return {
        ...field,
        validate: (value: unknown, { siblingData }: Sibling) =>
          siblingData?.linkType === 'internal' || isSafeLinkUrl(value) || ar.editor.unsafeLink,
      }
    }
    if (field.name === 'doc' && field.type === 'relationship') {
      return {
        ...field,
        validate: async (
          value: unknown,
          { req, siblingData }: Sibling & { req: PayloadRequest },
        ) => {
          if (siblingData?.linkType !== 'internal') return true
          const id = linkedArticleId(value)
          if (id == null) return ar.editor.missingArticle
          if (!req?.payload) return true
          const { totalDocs } = await req.payload.count({
            collection: 'articles',
            where: { id: { equals: id } },
            overrideAccess: true,
            req,
          })
          return totalDocs > 0 || ar.editor.missingArticle
        },
      } as Field
    }
    return field
  })

/** Links: external (safe schemes only) or internal to an article. */
export const safeLinkFeature = () =>
  LinkFeature({
    enabledCollections: ['articles'],
    maxDepth: 1,
    fields: ({ defaultFields }) => withServerChecks(defaultFields as Field[]),
  })
