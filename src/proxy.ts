import { NextResponse, type NextRequest } from 'next/server'

/**
 * payload-totp's admin provider reads the current path from `x-pathname` to send
 * unverified sessions to 2FA setup/verify without a redirect loop. Server components
 * only see request headers, so the header is set on the forwarded request.
 *
 * It also returns people to the page they came from (`back`). For someone who has just set a
 * password from an invite or reset link that page is the used link, which only tells them
 * they are already signed in; they go on to the dashboard instead.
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
  return NextResponse.next({ request: { headers } })
}

export const config = {
  matcher: ['/admin/:path*'],
}
