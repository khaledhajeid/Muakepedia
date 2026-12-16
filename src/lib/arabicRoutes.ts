/**
 * Public URLs are Arabic (`/بحث`, later `/مقالة/<slug>`), but App Router
 * folders with non-ASCII names 404 under `next dev`/`next start`
 * (vercel/next.js#10084). Folders stay ASCII and these rewrites map the
 * Arabic paths onto them. Browsers send the percent-encoded form, so both
 * spellings are registered.
 */
export const arabicRoutes = [
  { arabic: '/بحث', internal: '/search' },
  { arabic: '/التصنيف', internal: '/tree' },
] as const

export function arabicRewrites() {
  return arabicRoutes.flatMap(({ arabic, internal }) => {
    const encoded = encodeURI(arabic)
    return [
      { source: arabic, destination: internal },
      ...(encoded !== arabic ? [{ source: encoded, destination: internal }] : []),
    ]
  })
}
