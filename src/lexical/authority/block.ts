import type { Block } from 'payload'

import { ar } from '../../i18n/ar'
import { AUTHORITIES, AUTHORITY_BLOCK, authorityLink, isAuthority } from '../authorities'

const t = ar.editor.authority

/** A term's identifier in an authority file, cited inline (src/lexical/authorities.ts). */
export const AuthorityBlock: Block = {
  slug: AUTHORITY_BLOCK,
  interfaceName: 'AuthorityBlock',
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    disableBlockName: true,
    components: { Block: '/lexical/authority/Chip#AuthorityChip' },
  },
  fields: [
    {
      name: 'authority',
      label: t.authority,
      type: 'select',
      required: true,
      defaultValue: 'mesh',
      options: AUTHORITIES.map((value) => ({ value, label: t.authorities[value] })),
      validate: (value: unknown) => (isAuthority(value) ? true : t.errors.authority),
    },
    {
      name: 'identifier',
      label: t.identifier,
      type: 'text',
      required: true,
      admin: { description: t.identifierHint, className: 'mk-formula-source' },
      validate: (value: unknown, { siblingData }: { siblingData?: { authority?: unknown } }) =>
        authorityLink(siblingData?.authority, value) ? true : t.errors.identifier,
    },
  ],
}
