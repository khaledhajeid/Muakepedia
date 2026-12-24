import { NextResponse, type NextRequest } from 'next/server'

/**
 * Server components only see request headers, so the current path is set on the forwarded
 * request as `x-pathname` (replacing any the client sent):
 * - payload-totp's admin provider reads it to send unverified sessions to 2FA setup/verify
 *   without a redirect loop;
 * - an article's not-found file reads it to show the archived article's tombstone (P3-19):
 *   `not-found.tsx` takes no props and doesn't know which address it is answering.
 */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers)
  headers.set('x-pathname', request.nextUrl.pathname)
  return NextResponse.next({ request: { headers } })
}

export const config = {
  // Static strings only. The article route in both spellings: browsers send the encoded one.
  matcher: [
    '/admin/:path*',
    '/a/:path*',
    '/مقالة/:path*',
    '/%D9%85%D9%82%D8%A7%D9%84%D8%A9/:path*',
  ],
}
