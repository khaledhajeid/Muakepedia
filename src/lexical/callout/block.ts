import {
  BlocksFeature,
  BoldFeature,
  InlineToolbarFeature,
  ItalicFeature,
  lexicalEditor,
  OrderedListFeature,
  ParagraphFeature,
  SubscriptFeature,
  SuperscriptFeature,
  UnorderedListFeature,
} from '@payloadcms/richtext-lexical'
import type { Block } from 'payload'

import { ar } from '../../i18n/ar'
import {
  CALLOUT_BLOCK,
  CALLOUT_BODY_MAX_CHARS,
  CALLOUT_KINDS,
  CALLOUT_TITLE_MAX_CHARS,
  isCalloutKind,
} from '../callouts'
import { plainText } from '../footnotes'
import { safeLinkFeature } from '../linkFeature'
import { PasteCleanupFeature } from '../pasteCleanupFeature/feature.server'
import { textInlineBlocks } from '../shortText'

const t = ar.editor.callout

/** A boxed note, definition, example or warning in the body (src/lexical/callouts.ts). */
export const CalloutBlock: Block = {
  slug: CALLOUT_BLOCK,
  interfaceName: 'CalloutBlock',
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    disableBlockName: true,
    components: { Block: '/lexical/callout/Preview#CalloutPreview' },
  },
  fields: [
    {
      name: 'kind',
      label: t.kind,
      type: 'radio',
      required: true,
      defaultValue: 'note',
      options: CALLOUT_KINDS.map((value) => ({ value, label: t.kinds[value] })),
      admin: { layout: 'horizontal' },
      validate: (value: unknown) => (isCalloutKind(value) ? true : t.errors.kind),
    },
    {
      name: 'title',
      label: t.title,
      type: 'text',
      admin: { description: t.titleHint },
      validate: (value: unknown) =>
        typeof value === 'string' && value.trim().length > CALLOUT_TITLE_MAX_CHARS
          ? t.errors.titleTooLong
          : true,
    },
    {
      name: 'body',
      label: t.body,
      type: 'richText',
      required: true,
      admin: { description: t.bodyHint },
      // Short text that may run to a list: no headings, quotations, figures or footnotes.
      editor: lexicalEditor({
        features: () => [
          ParagraphFeature(),
          BoldFeature(),
          ItalicFeature(),
          SubscriptFeature(),
          SuperscriptFeature(),
          UnorderedListFeature(),
          OrderedListFeature(),
          safeLinkFeature(),
          BlocksFeature({ inlineBlocks: textInlineBlocks }),
          PasteCleanupFeature(),
          InlineToolbarFeature(),
        ],
      }),
      validate: (value: unknown) => {
        const text = plainText(value)
        if (!text) return t.errors.empty
        if (text.length > CALLOUT_BODY_MAX_CHARS) return t.errors.tooLong
        return true
      },
    },
  ],
}
