import { describe, expect, it } from 'vitest'

import { checkPassword, PASSWORD_MAX } from '@/auth/passwordPolicy'

describe('checkPassword', () => {
  it('accepts a long, unpredictable passphrase', () => {
    expect(checkPassword('river-lamp-quartz-71', 'sara@example.com')).toBeNull()
    expect(checkPassword('قمر يضيء فوق الوادي', 'sara@example.com')).toBeNull()
  })

  it('rejects short passwords', () => {
    expect(checkPassword('Sh0rt!pass', null)).toMatch('12')
  })

  it('rejects overly long passwords', () => {
    expect(checkPassword('a1b2c3d4'.repeat(PASSWORD_MAX), null)).toMatch(String(PASSWORD_MAX))
  })

  it('rejects common and repetitive passwords', () => {
    expect(checkPassword('Password1234', null)).not.toBeNull()
    expect(checkPassword('aaaaaaaaaaaaaa', null)).not.toBeNull()
  })

  it('rejects passwords built from the email or the site name', () => {
    expect(checkPassword('sara.ahmad-2026!', 'sara.ahmad@example.com')).not.toBeNull()
    expect(checkPassword('Muakepedia-2026!', null)).not.toBeNull()
    expect(checkPassword('موسوعة مواكب ٢٠٢٦', null)).not.toBeNull()
  })
})
