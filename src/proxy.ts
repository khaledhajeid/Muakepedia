import { NextResponse, type NextRequest } from 'next/server'

import { adminPolicy } from './security/headers'

/**
 * payload-totp's admin provider reads the current path from `x-pathname` to send
 * unverified sessions to 2FA setup/verify without a redirect loop. Server components
 * only see request headers, so the header is set on the forwarded request.
 *
 * It also returns people to the page they came from (`back`). For someone who has just set a
 * password from an invite or reset link that page is the used link, which only tells them
 * they are already signed in; they go on to the dashboard instead.
 *
 * And it gives each admin page its content policy (P5-05), with a nonce made for that request.
 * Next.js reads the policy from the request headers and puts the nonce on its own scripts.
 */
export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl
  if (
    /^\/admin\/(setup|verify)-totp$/.test(pathname) &&
    searchParams.get('back')?.startsWith('/admin/reset/')
  ) {
    const url = request.nextUrl.clone()
    url.searchParams.delete('back')
    return NextResponse.redirect(url)
  }
  const headers = new Headers(request.headers)
  headers.set('x-pathname', pathname)
  const policy = adminPolicy(btoa(crypto.randomUUID()))
  headers.set('Content-Security-Policy', policy)
  const response = NextResponse.next({ request: { headers } })
  response.headers.set('Content-Security-Policy', policy)
  return response
}

export const config = {
  matcher: ['/admin/:path*'],
}
