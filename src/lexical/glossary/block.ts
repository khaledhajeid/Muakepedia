import type { Block, PayloadRequest } from 'payload'

import { ar } from '../../i18n/ar'
import { GLOSSARY_BLOCK } from '../glossary'

const t = ar.editor.glossaryTerm

/** A term in the sentence, linked to its concept in the term base (src/lexical/glossary.ts). */
export const GlossaryTermBlock: Block = {
  slug: GLOSSARY_BLOCK,
  interfaceName: 'GlossaryTermBlock',
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    disableBlockName: true,
    components: { Block: '/lexical/glossary/Chip#GlossaryTermChip' },
  },
  fields: [
    {
      name: 'text',
      label: t.text,
      type: 'text',
      required: true,
      admin: { description: t.textHint },
    },
    {
      name: 'concept',
      label: t.concept,
      type: 'relationship',
      relationTo: 'concepts',
      required: true,
      // The picker offers no concept merged or split away. Payload's own check would re-read
      // every stored link on each save, so a concept merged after it was linked would block
      // saving the body; checklist item 8 asks for active concepts at publication instead.
      filterOptions: { status: { in: ['draft', 'active', 'deprecated'] } },
      validate: (value: unknown, { req }: { req: PayloadRequest }) =>
        value != null || req.t('validation:required'),
      admin: { description: t.conceptHint, allowCreate: false },
    },
  ],
}
