import type { Block } from 'payload'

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
      // Not a concept merged or split away: link the one that replaced it.
      filterOptions: { status: { in: ['draft', 'active', 'deprecated'] } },
      admin: { description: t.conceptHint, allowCreate: false },
    },
  ],
}
