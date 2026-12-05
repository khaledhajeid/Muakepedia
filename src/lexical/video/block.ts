import type { Block } from 'payload'

import { ar } from '../../i18n/ar'
import { plainText } from '../footnotes'
import { shortTextEditor } from '../shortText'
import {
  parseVideoUrl,
  VIDEO_BLOCK,
  VIDEO_CAPTION_MAX_CHARS,
  VIDEO_CREDIT_MAX_CHARS,
  VIDEO_TITLE_MAX_CHARS,
} from '../video'

const t = ar.editor.video

const requiredText = (max: number, empty: string, tooLong: string) => (value: unknown) => {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) return empty
  return text.length > max ? tooLong : true
}

/** A video from YouTube, Vimeo, Cloudflare Stream or Bunny Stream (src/lexical/video.ts). */
export const VideoBlock: Block = {
  slug: VIDEO_BLOCK,
  interfaceName: 'VideoBlock',
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    disableBlockName: true,
    components: { Block: '/lexical/video/Preview#VideoPreview' },
  },
  fields: [
    {
      name: 'url',
      label: t.url,
      type: 'text',
      required: true,
      admin: { description: t.urlHint, className: 'mk-ltr-source' },
      validate: (value: unknown) => (parseVideoUrl(value) ? true : t.errors.url),
    },
    {
      name: 'title',
      label: t.title,
      type: 'text',
      required: true,
      admin: { description: t.titleHint },
      validate: requiredText(VIDEO_TITLE_MAX_CHARS, t.errors.noTitle, t.errors.titleTooLong),
    },
    {
      name: 'credit',
      label: t.credit,
      type: 'text',
      required: true,
      admin: { description: t.creditHint },
      validate: requiredText(VIDEO_CREDIT_MAX_CHARS, t.errors.noCredit, t.errors.creditTooLong),
    },
    {
      name: 'caption',
      label: t.caption,
      type: 'richText',
      admin: { description: t.captionHint },
      editor: shortTextEditor(),
      validate: (value: unknown) =>
        plainText(value).length > VIDEO_CAPTION_MAX_CHARS ? t.errors.captionTooLong : true,
    },
  ],
}
