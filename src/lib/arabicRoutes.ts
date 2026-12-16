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

/**
 * The public (Arabic) path of a route: a prerendered page knows itself by its internal
 * folder (`/tree`), the reader by its Arabic address (`/التصنيف`).
 */
export function publicPathOf(path: string): string {
  for (const { arabic, internal } of arabicRoutes)
    if (path === internal || path.startsWith(`${internal}/`))
      return arabic + path.slice(internal.length)
  return path
}
