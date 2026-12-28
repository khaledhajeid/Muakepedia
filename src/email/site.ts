/** The site's own address. Never taken from the request: a forged Host must not end up in a link. */
export const siteURL = (): string =>
  (process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000').replace(/\/+$/, '')

/** A page of the admin, by its path under `/admin`. */
export const adminURL = (path: string): string => `${siteURL()}/admin/${path.replace(/^\/+/, '')}`

/** An article's permanent link by code (`/a/MAA-000123`), which leads on to its address. */
export const articleCodeURL = (code: string): string => `${siteURL()}/a/${encodeURIComponent(code)}`
