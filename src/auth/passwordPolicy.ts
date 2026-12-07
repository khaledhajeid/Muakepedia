/**
 * Staff password policy, after NIST SP 800-63B: length over composition rules.
 * At least 12 characters, at most 128, not built from the account's email or the
 * site's name, and not one of the passwords attackers try first.
 */
import { ar } from '@/i18n/ar'

const t = ar.users.passwordPolicy

export const PASSWORD_MIN = 12
export const PASSWORD_MAX = 128

const COMMON = new Set([
  'password1234',
  'password12345',
  'password123456',
  '123456789012',
  '1234567890123',
  'qwertyuiop12',
  'qwerty123456',
  'iloveyou1234',
  'administrator',
  'admin1234567',
  'letmein12345',
  'welcome12345',
  'changeme1234',
  'abcdefghijkl',
  'abc123456789',
])

const SITE_WORDS = ['muakepedia', 'muwakib', 'mowakeb', 'مواكب', 'مُواكب']

const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/ُ/g, '')

/** Returns an Arabic error message, or null when the password is acceptable. */
export function checkPassword(password: string, email?: string | null): string | null {
  const length = [...password].length
  if (length < PASSWORD_MIN) return t.tooShort(PASSWORD_MIN)
  if (length > PASSWORD_MAX) return t.tooLong(PASSWORD_MAX)

  const p = normalize(password)
  if (new Set(p).size < 4) return t.repetitive
  if (COMMON.has(p)) return t.common

  const local = email ? normalize(email.split('@')[0] ?? '') : ''
  if (local.length >= 4 && p.includes(local)) return t.fromEmail
  if (SITE_WORDS.some((w) => p.includes(normalize(w)))) {
    return t.fromSiteName
  }
  return null
}
