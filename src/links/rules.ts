/*
 * When a link counts as broken (P5-07a; Doc 2 §5.2.5: links are reviewed periodically).
 *
 * Only an answer that can't mean anything else counts: the page is gone (404, 410), the DOI
 * isn't registered, or the host no longer exists; and only once two checks on different nights
 * agree. Everything short of that is «unverified», never «broken»: many publishers refuse
 * robots (403, 429), some sites answer only their own country, and a server may be down for a
 * night. Readers are told a link is dead on the strength of this, so it must not guess.
 */

/** In the order the admin's list sorts them: what needs someone first. */
export const LINK_STATUSES = ['broken', 'unverified', 'pending', 'ok'] as const
export type LinkStatus = (typeof LINK_STATUSES)[number]

/** Why a link isn't fine. The first three are final answers, the others aren't. */
export const LINK_REASONS = [
  'notFound',
  'noDoi',
  'noHost',
  'refused',
  'server',
  'unreachable',
  'certificate',
  'redirects',
  'address',
] as const
export type LinkReason = (typeof LINK_REASONS)[number]

const GONE: readonly LinkReason[] = ['notFound', 'noDoi', 'noHost']

export type Outcome = { ok: true; http?: number } | { ok: false; reason: LinkReason; http?: number }

/** Checks that must agree before a link is called broken. */
export const CONFIRMATIONS = 2

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
/**
 * When to look again: a working link monthly, a doubtful one weekly, a first failure the next
 * night. A little under the round figure, so the nightly run doesn't miss it by minutes.
 */
const AGAIN = { ok: 30 * DAY - 4 * HOUR, doubt: 7 * DAY - 4 * HOUR, confirm: 20 * HOUR }

export type LinkState = {
  status: LinkStatus
  reason: LinkReason | null
  httpStatus: number | null
  failures: number
  failingSince: string | null
  checkedAt: string
  nextCheckAt: string
}

/** A link's state after a check. */
export function nextState(
  prev: Partial<Pick<LinkState, 'status' | 'failures' | 'failingSince'>>,
  outcome: Outcome,
  now: Date,
): LinkState {
  const at = (ms: number) => new Date(now.getTime() + ms).toISOString()
  const base = { httpStatus: outcome.http ?? null, checkedAt: now.toISOString() }
  if (outcome.ok) {
    return {
      ...base,
      status: 'ok',
      reason: null,
      failures: 0,
      failingSince: null,
      nextCheckAt: at(AGAIN.ok),
    }
  }
  const { reason } = outcome
  const failingSince = prev.failingSince ?? base.checkedAt
  if (GONE.includes(reason)) {
    const failures = (prev.failures ?? 0) + 1
    const broken = failures >= CONFIRMATIONS
    return {
      ...base,
      status: broken ? 'broken' : 'unverified',
      reason,
      failures,
      failingSince,
      nextCheckAt: at(broken ? AGAIN.doubt : AGAIN.confirm),
    }
  }
  // No answer tonight says nothing new about a link already known to be broken.
  return {
    ...base,
    status: prev.status === 'broken' ? 'broken' : 'unverified',
    reason,
    failures: prev.failures ?? 0,
    failingSince,
    nextCheckAt: at(AGAIN.doubt),
  }
}

/** Longest address checked: the unique index on it can't hold much more. */
const MAX_LENGTH = 2000

/** The address a link is checked under: web links only, without fragment or credentials. */
export function checkableUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\s*https?:\/\//i.test(value)) return null
  try {
    const url = new URL(value.trim())
    url.hash = ''
    url.username = ''
    url.password = ''
    return url.href.length <= MAX_LENGTH ? url.href : null
  } catch {
    return null
  }
}

/** Older DOIs hold `#`, `?`, `<` and `;`, which would otherwise end the address early. */
export const doiUrl = (doi: string) =>
  `https://doi.org/${encodeURI(doi).replace(/[?#]/g, encodeURIComponent)}`

/** The DOI a link resolves, when it is one. */
export function doiOf(url: string): string | null {
  const { hostname, pathname } = new URL(url)
  if (hostname !== 'doi.org' && hostname !== 'dx.doi.org') return null
  try {
    const doi = decodeURIComponent(pathname.slice(1))
    return /^10\.\d{4,9}\/\S+$/.test(doi) ? doi : null
  } catch {
    return null
  }
}
