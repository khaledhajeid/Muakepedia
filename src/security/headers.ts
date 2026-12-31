/*
 * Security headers (P5-05; docs/OPERATIONS.md «Security headers»). Two content policies:
 *
 * - The public site is prerendered and served from the CDN, so its HTML can't carry a nonce
 *   made for each request. Its policy allows inline scripts (Next.js writes the page's data as
 *   some) but limits where anything may be loaded from, sent to or framed.
 * - The admin renders on every request. Its policy, set in src/proxy.ts, runs only scripts
 *   carrying that request's nonce, and what those scripts load themselves.
 *
 * Read by next.config.ts at build time and by the proxy at run time, so nothing here may
 * import application code.
 */

type Env = Record<string, string | undefined>
type Header = { key: string; value: string }

const TURNSTILE = 'https://challenges.cloudflare.com'

/** The players src/lexical/video.ts builds addresses for. */
export const VIDEO_PLAYERS = [
  'https://www.youtube-nocookie.com',
  'https://player.vimeo.com',
  'https://iframe.videodelivery.net',
  // Cloudflare Stream's player at an account's own address (`customer-….cloudflarestream.com`).
  'https://*.cloudflarestream.com',
  'https://iframe.mediadelivery.net',
]

/** Payload's code editor (JSON fields) loads itself, its styles and its icons from here. */
const CODE_EDITOR = 'https://cdn.jsdelivr.net'

/**
 * Payload's inline script that picks the theme when the browser doesn't tell the server which
 * one it prefers. It carries no nonce, so it is allowed by its hash; a new version of the
 * script fails tests/unit/securityHeaders.test.ts, which prints the hash to put here.
 */
export const PAYLOAD_THEME_SCRIPT = "'sha256-eW4XVtkvWTCtmjlnNAPE5rZMcNdfXCcVtmT7b4zs/SM='"

const origin = (url: string | undefined): string[] => {
  try {
    return url ? [new URL(url).origin] : []
  } catch {
    return []
  }
}

/**
 * Where stored files come from: their public address, and R2 itself, which Payload's file route
 * redirects to with a signed link (a policy is checked again after a redirect).
 */
const files = (env: Env) => [...origin(env.R2_PUBLIC_URL), ...origin(env.R2_ENDPOINT)]

/** Where the browser sends error reports (P5-07): the address in the Sentry project's DSN. */
const reports = (env: Env) => origin(env.NEXT_PUBLIC_SENTRY_DSN)

/** Vercel's comment toolbar, on preview deployments only. */
const toolbar = (env: Env, ...sources: string[]) =>
  env.VERCEL_ENV === 'preview' ? ['https://vercel.live', ...sources] : []

const isDev = (env: Env) => env.NODE_ENV === 'development'

const policy = (directives: Record<string, string[]>) =>
  Object.entries(directives)
    .map(([name, sources]) => [name, ...sources].join(' '))
    .join('; ')

const shared = {
  'default-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'none'"],
  'form-action': ["'self'"],
  // The admin's live preview frames the site's own pages.
  'frame-ancestors': ["'self'"],
}

export function publicPolicy(env: Env = process.env): string {
  return policy({
    ...shared,
    'script-src': [
      "'self'",
      "'unsafe-inline'",
      TURNSTILE,
      ...toolbar(env),
      ...(isDev(env) ? ["'unsafe-eval'"] : []),
    ],
    // Formulas (KaTeX) and React place glyphs and sizes in style attributes.
    'style-src': ["'self'", "'unsafe-inline'", ...toolbar(env)],
    'img-src': ["'self'", 'data:', 'blob:', ...files(env), ...toolbar(env, 'https://vercel.com')],
    'font-src': ["'self'", ...toolbar(env, 'https://assets.vercel.com')],
    'connect-src': [
      "'self'",
      ...reports(env),
      ...toolbar(env, 'wss://ws-us3.pusher.com'),
      ...(isDev(env) ? ['ws:'] : []),
    ],
    'frame-src': ["'self'", TURNSTILE, ...VIDEO_PLAYERS, ...toolbar(env)],
  })
}

export function adminPolicy(nonce: string, env: Env = process.env): string {
  return policy({
    ...shared,
    'script-src': [
      `'nonce-${nonce}'`,
      PAYLOAD_THEME_SCRIPT,
      "'strict-dynamic'",
      ...(isDev(env) ? ["'unsafe-eval'"] : []),
    ],
    'style-src': ["'self'", "'unsafe-inline'", CODE_EDITOR, ...toolbar(env)],
    'img-src': ["'self'", 'data:', 'blob:', ...files(env), ...toolbar(env, 'https://vercel.com')],
    'font-src': ["'self'", 'data:', CODE_EDITOR, ...toolbar(env, 'https://assets.vercel.com')],
    // Uploads go straight from the browser to R2.
    'connect-src': [
      "'self'",
      ...files(env),
      ...reports(env),
      ...toolbar(env, 'wss://ws-us3.pusher.com'),
      ...(isDev(env) ? ['ws:'] : []),
    ],
    'worker-src': ["'self'", 'blob:'],
    'frame-src': ["'self'", ...VIDEO_PLAYERS, ...toolbar(env)],
  })
}

/** API answers are data and files: nothing in one may run as a page. */
export const API_POLICY =
  "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'"

/** Sent with every response. */
export const COMMON_HEADERS: Header[] = [
  // Two years. `preload` waits for the site's own domain: it commits every subdomain.
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // For browsers that don't know `frame-ancestors`.
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
  },
]

/** The rules for next.config.ts. The admin's policy is the proxy's to set. */
export function securityHeaders(env: Env = process.env) {
  const csp = (value: string): Header[] => [{ key: 'Content-Security-Policy', value }]
  return [
    { source: '/:path*', headers: COMMON_HEADERS },
    { source: '/((?!api/|admin$|admin/).*)', headers: csp(publicPolicy(env)) },
    // Payload's GraphQL playground, in development only, is a page under /api.
    ...(isDev(env) ? [] : [{ source: '/api/:path*', headers: csp(API_POLICY) }]),
  ]
}
