import type { PayloadRequest } from 'payload'

import type { User } from '@/payload-types'

/**
 * Staff roles and capability checks. Every check treats a deactivated account as
 * signed out, so deactivating someone takes effect on their next request even if
 * their session is still valid. P1-04 builds scope checks on top of these.
 */
export const ROLES = ['superAdmin', 'editor', 'reviewer'] as const
export type Role = (typeof ROLES)[number]

export const CAPABILITIES = ['knowledgeEngineer', 'terminologist'] as const
export type Capability = (typeof CAPABILITIES)[number]

type MaybeUser = PayloadRequest['user'] | User | null | undefined

/** The signed-in staff user, or null when signed out, deactivated, or not a staff account. */
export function activeUser(user: MaybeUser): User | null {
  if (!user || user.collection !== 'users') return null
  return user.active === false ? null : (user as User)
}

export const hasRole = (user: MaybeUser, ...roles: Role[]): boolean => {
  const u = activeUser(user)
  return Boolean(u && roles.includes(u.role))
}

export const isSuperAdmin = (user: MaybeUser): boolean => hasRole(user, 'superAdmin')

export const hasCapability = (user: MaybeUser, capability: Capability): boolean => {
  const u = activeUser(user)
  return Boolean(u && (u.role === 'superAdmin' || u.capabilities?.includes(capability)))
}

/** The id behind a relationship value, whether populated or not. */
export const relationId = (value: number | { id: number } | null | undefined): number | null =>
  value == null ? null : typeof value === 'object' ? value.id : value
