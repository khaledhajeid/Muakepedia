/**
 * Public URLs are Arabic (`/بحث`, `/مقالة/<slug>`), but App Router
 * folders with non-ASCII names 404 under `next dev`/`next start`
 * (vercel/next.js#10084). Folders stay ASCII and these rewrites map the
 * Arabic paths onto them. Browsers send the percent-encoded form, so both
 * spellings are registered.
 */
export const arabicRoutes = [
  { arabic: '/بحث', internal: '/search' },
  { arabic: '/التصنيف', internal: '/tree' },
  { arabic: '/مقالة', internal: '/article' },
  { arabic: '/الفهرس', internal: '/az' },
  { arabic: '/المؤلفون', internal: '/authors' },
  { arabic: '/عن-الموسوعة', internal: '/about' },
  { arabic: '/السياسات', internal: '/policies' },
  { arabic: '/السياسة-التحريرية', internal: '/editorial-policy' },
  { arabic: '/الإطار-النظري', internal: '/framework' },
  { arabic: '/اتصل-بنا', internal: '/contact' },
  { arabic: '/النشرة', internal: '/newsletter' },
] as const

/** Each Arabic path and the pages below it (`/التصنيف/MAK-SCI` → `/tree/MAK-SCI`). */
export function arabicRewrites() {
  return arabicRoutes.flatMap(({ arabic, internal }) => {
    const encoded = encodeURI(arabic)
    return (encoded !== arabic ? [arabic, encoded] : [arabic]).flatMap((source) => [
      { source, destination: internal },
      { source: `${source}/:rest+`, destination: `${internal}/:rest+` },
    ])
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
