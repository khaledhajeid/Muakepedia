import { createHmac, timingSafeEqual } from 'node:crypto'

/*
 * The links in the newsletter's emails (P4-05): `<id>.<signature>`, the signature a keyed hash
 * (HMAC-SHA256 with the Payload secret) of what the link is for. Nothing is stored for them.
 *
 * - Confirming signs the time the confirmation was requested: a new request makes the older
 *   links useless, and a link lasts `CONFIRM_TTL_MS`.
 * - Leaving signs the address: the link works for as long as that address is on the list, from
 *   any email that carried it.
 */

export const CONFIRM_TTL_MS = 7 * 24 * 60 * 60_000

export type Purpose = 'confirm' | 'unsubscribe'

const TOKEN = /^([1-9][0-9]{0,9})\.([A-Za-z0-9_-]{43})$/

const sign = (secret: string, purpose: Purpose, id: number, bound: string) =>
  createHmac('sha256', secret).update(`newsletter:${purpose}:${id}:${bound}`).digest('base64url')

/** A link's token for subscriber `id`, bound to `bound` (the request time, or the address). */
export const makeToken = (secret: string, purpose: Purpose, id: number, bound: string): string =>
  `${id}.${sign(secret, purpose, id, bound)}`

/** The subscriber a token names, before its signature is checked; null when malformed. */
export function tokenId(token: unknown): number | null {
  if (typeof token !== 'string') return null
  const match = TOKEN.exec(token)
  return match ? Number(match[1]) : null
}

/** Whether `token` is the one for `id` and `bound`, compared in constant time. */
export function checkToken(
  secret: string,
  purpose: Purpose,
  token: unknown,
  id: number,
  bound: string,
): boolean {
  if (typeof token !== 'string' || tokenId(token) !== id) return false
  const given = Buffer.from(token)
  const wanted = Buffer.from(makeToken(secret, purpose, id, bound))
  return given.length === wanted.length && timingSafeEqual(given, wanted)
}
