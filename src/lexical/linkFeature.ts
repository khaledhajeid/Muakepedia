import { LinkFeature } from '@payloadcms/richtext-lexical'
import type { Field } from 'payload'

import { ar } from '../i18n/ar'
import { isSafeLinkUrl } from './linkUrl'

/** A link's URL must pass `isSafeLinkUrl`, on the server too (internal links store no URL). */
const withSafeUrl = (fields: Field[]): Field[] =>
  fields.map((field) =>
    'name' in field && field.name === 'url' && field.type === 'text'
      ? {
          ...field,
          validate: (value: unknown, { siblingData }: { siblingData?: { linkType?: string } }) =>
            siblingData?.linkType === 'internal' || isSafeLinkUrl(value) || ar.editor.unsafeLink,
        }
      : field,
  )

/** Links: external (safe schemes only) or internal to an article. */
export const safeLinkFeature = () =>
  LinkFeature({
    enabledCollections: ['articles'],
    maxDepth: 1,
    fields: ({ defaultFields }) => withSafeUrl(defaultFields as Field[]),
  })
