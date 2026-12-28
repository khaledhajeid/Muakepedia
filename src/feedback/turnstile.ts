import { randomUUID } from 'node:crypto'

import { TURNSTILE_ACTION } from '@/lib/feedback'

/*
 * Server-side check of a Turnstile token (Cloudflare's siteverify). A token is good once and
 * for five minutes; anything but a clear yes (an error, a timeout, a malformed answer) is a no,
 * so an outage at Cloudflare closes the form rather than opening it to bots.
 */
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

export const TOKEN_MAX = 2048

export async function verifyTurnstile(
  token: string,
  {
    secret,
    ip,
    action = TURNSTILE_ACTION,
    fetchImpl = fetch,
  }: { secret: string; ip?: string | null; action?: string; fetchImpl?: typeof fetch },
): Promise<boolean> {
  if (!token || token.length > TOKEN_MAX) return false
  try {
    const res = await fetchImpl(SITEVERIFY, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        secret,
        response: token,
        ...(ip && { remoteip: ip }),
        idempotency_key: randomUUID(),
      }),
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    })
    if (!res.ok) return false
    const body = (await res.json()) as { success?: unknown; action?: unknown }
    // A token made for another form is refused. Test keys answer without an action.
    if (body.action !== undefined && body.action !== action) return false
    return body.success === true
  } catch {
    return false
  }
}
