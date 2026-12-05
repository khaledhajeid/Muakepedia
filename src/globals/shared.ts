import type { Access, FieldHook } from 'payload'

import { isSuperAdmin } from '@/access/roles'
import { ar } from '@/i18n/ar'

/*
 * Shared by the site's pages and settings (PLAN §8 "Site pages / team / policy"): the
 * public reads them, only the Super Admin changes them, and the admin shows them to no one
 * else. Writes stay behind payload-totp's 2FA wrapper; reads opt out of it per config.
 */

const errors = ar.sitePages.errors

export const GROUP = ar.sitePages.group

export const superAdminOnly: Access = ({ req }) => isSuperAdmin(req.user)

/** For `admin.hidden`: everyone but the Super Admin. */
export const notSuperAdmin = ({ user }: { user: unknown }) =>
  !isSuperAdmin(user as Parameters<typeof isSuperAdmin>[0])

/** Public reads, outside payload-totp's 2FA wrapper. */
export const publicRead = { totp: { disableAccessWrapper: { read: true } } }

const blank = (value: unknown) => value == null || String(value).trim() === ''

const EMAIL = /^[^\s@<>()"',;]+@[^\s@<>()"',;]+\.[^\s@<>()"',;]+$/

export const validateEmail = (value: unknown) =>
  blank(value) || EMAIL.test(String(value).trim()) ? true : errors.email

export const validatePhone = (value: unknown) =>
  blank(value) || /^\+?[0-9][0-9 ]{5,19}$/.test(String(value).trim()) ? true : errors.phone

/** A full https:// link: no other scheme reaches a public page. */
export const validateHttps = (value: unknown) => {
  if (blank(value)) return true
  try {
    const url = new URL(String(value).trim())
    return url.protocol === 'https:' && Boolean(url.hostname) ? true : errors.https
  } catch {
    return errors.https
  }
}

/** Field hook: stores an email trimmed and lowercased, or nothing. */
export const normalizeEmail: FieldHook = ({ value }) =>
  typeof value === 'string' && value.trim() ? value.trim().toLowerCase() : null
