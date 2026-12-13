import type { PayloadRequest } from 'payload'

import { hasCapability, hasRole } from '@/access/roles'
import type { User } from '@/payload-types'

type MaybeUser = PayloadRequest['user'] | User | null | undefined

/**
 * Who works on the term base (P2-26; Doc 2 §3, table of decision rights): editors, the Super
 * Admin and the terminology officer (the `terminologist` capability, held by any role) record
 * and edit concepts and terms, and may be the second checker of a record. Only the officer
 * makes a record «موثّق» (the Super Admin holds every capability).
 */
export const editsTerms = (user: MaybeUser): boolean =>
  hasRole(user, 'editor', 'superAdmin') || hasCapability(user, 'terminologist')

export const documentsTerms = (user: MaybeUser): boolean => hasCapability(user, 'terminologist')
