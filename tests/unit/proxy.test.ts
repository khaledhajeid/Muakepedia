import { NextRequest } from 'next/server'
import { describe, expect, it } from 'vitest'

import { proxy } from '@/proxy'

const visit = (path: string) => proxy(new NextRequest(`http://localhost:3000${path}`))

describe('Admin proxy', () => {
  it('drops a used password link as the page to return to after the code', () => {
    for (const step of ['setup-totp', 'verify-totp']) {
      const response = visit(`/admin/${step}?back=${encodeURIComponent('/admin/reset/abc')}`)
      expect(response.headers.get('location')).toBe(`http://localhost:3000/admin/${step}`)
    }
  })

  it('keeps any other page to return to, and passes the path on', () => {
    const back = encodeURIComponent('/admin/collections/articles/4')
    const response = visit(`/admin/verify-totp?back=${back}`)
    expect(response.headers.get('location')).toBeNull()
    expect(response.headers.get('x-middleware-request-x-pathname')).toBe('/admin/verify-totp')
    expect(visit('/admin/reset/abc').headers.get('location')).toBeNull()
  })
})
