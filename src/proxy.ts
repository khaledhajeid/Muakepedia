import { NextResponse, type NextRequest } from 'next/server'

/**
 * payload-totp's admin provider reads the current path from `x-pathname` to send
 * unverified sessions to 2FA setup/verify without a redirect loop. Server components
 * only see request headers, so the header is set on the forwarded request.
 */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers)
  headers.set('x-pathname', request.nextUrl.pathname)
  return NextResponse.next({ request: { headers } })
}

export const config = {
  matcher: ['/admin/:path*'],
}
