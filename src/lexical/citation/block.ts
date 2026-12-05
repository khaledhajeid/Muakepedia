import type { Block, Validate } from 'payload'

import { ar } from '../../i18n/ar'
import {
  CITATION_BLOCK,
  CITATION_MODES,
  type CitationFields,
  LOCATOR_MAX_CHARS,
  LOCATOR_TYPES,
} from '../citations'

const t = ar.editor.citation

const blank = (v: unknown) => v == null || (typeof v === 'string' && v.trim() === '')
const short: Validate = (value) =>
  blank(value) || String(value).trim().length <= LOCATOR_MAX_CHARS ? true : t.errors.tooLong

/**
 * Inline author–date citation in the body (src/lexical/citations.ts). The in-text form is
 * derived from the reference; editors choose the reference, the form and where in the work.
 */
export const CitationBlock: Block = {
  slug: CITATION_BLOCK,
  interfaceName: 'CitationBlock',
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    disableBlockName: true,
    components: { Block: '/lexical/citation/Chip#CitationChip' },
  },
  fields: [
    {
      name: 'reference',
      label: t.reference,
      type: 'relationship',
      relationTo: 'references',
      required: true,
      admin: { description: t.referenceHint },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'mode',
          label: t.mode,
          type: 'select',
          // Unset reads as the default (src/lexical/citations.ts).
          defaultValue: 'parenthetical',
          options: CITATION_MODES.map((value) => ({ value, label: t.modes[value] })),
        },
        { name: 'volume', label: t.volume, type: 'text', validate: short },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'locatorType',
          label: t.locatorType,
          type: 'select',
          defaultValue: 'page',
          options: LOCATOR_TYPES.map((value) => ({ value, label: t.locatorTypes[value] })),
        },
        {
          name: 'locator',
          label: t.locator,
          type: 'text',
          admin: { description: t.locatorHint },
          // Doc 2 §5.2.4: direct quotations carry page numbers.
          validate: ((value, { siblingData }) => {
            if ((siblingData as CitationFields)?.directQuote && blank(value)) {
              return t.errors.locatorForQuote
            }
            return short(value, {} as never)
          }) as Validate,
        },
      ],
    },
    {
      name: 'directQuote',
      label: t.directQuote,
      type: 'checkbox',
      admin: { description: t.directQuoteHint },
    },
    // Doc 2 §5.2.3: a source not read directly is cited through the one that was.
    {
      name: 'secondary',
      label: t.secondary,
      type: 'checkbox',
      admin: { description: t.secondaryHint },
    },
    {
      type: 'row',
      admin: { condition: (_, sibling) => Boolean(sibling?.secondary) },
      fields: [
        {
          name: 'originalAuthor',
          label: t.originalAuthor,
          type: 'text',
          validate: ((value, { siblingData }) => {
            if ((siblingData as CitationFields)?.secondary && blank(value)) {
              return t.errors.originalAuthor
            }
            return true
          }) as Validate,
        },
        { name: 'originalYear', label: t.originalYear, type: 'text', validate: short },
      ],
    },
  ],
}
