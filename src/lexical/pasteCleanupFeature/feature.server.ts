import { createServerFeature } from '@payloadcms/richtext-lexical'

/** Cleans HTML pasted from Word, Google Docs and the web (src/lexical/pasteCleanup.ts). */
export const PasteCleanupFeature = createServerFeature({
  key: 'pasteCleanup',
  feature: {
    ClientFeature: '/lexical/pasteCleanupFeature/feature.client#PasteCleanupClientFeature',
  },
})
