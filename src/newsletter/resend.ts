/*
 * The newsletter's list at Resend (P4-05): Resend's Contacts, and the segment broadcasts are
 * sent to (`RESEND_NEWSLETTER_SEGMENT_ID`; Audiences are deprecated in favour of segments).
 * The database keeps who asked and when (consent); Resend holds who receives broadcasts. A
 * confirmed address is made a subscribed contact in the segment; one that leaves is marked
 * unsubscribed; one the Super Admin erases is deleted there too.
 *
 * Plain `fetch` on the REST API (https://resend.com/docs/api-reference/contacts), with the key
 * the email adapter already uses. Each call answers whether it went; failures are the
 * caller's to log, never thrown.
 */

const API = 'https://api.resend.com'

export type ContactsClient = {
  /** Makes `email` a subscribed contact, in the newsletter's segment when one is set. */
  subscribe: (email: string) => Promise<boolean>
  /** Marks `email` unsubscribed from every broadcast; true also when Resend never had it. */
  unsubscribe: (email: string) => Promise<boolean>
  /** Deletes the contact; true also when Resend never had it. */
  remove: (email: string) => Promise<boolean>
}

type Fetch = typeof fetch

export function resendContacts(
  key = process.env.RESEND_API_KEY,
  segment = process.env.RESEND_NEWSLETTER_SEGMENT_ID?.trim() || undefined,
  fetcher: Fetch = fetch,
): ContactsClient | null {
  if (!key) return null
  const call = (method: string, path: string, body?: unknown) =>
    fetcher(`${API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    })
  const contact = (email: string) => `/contacts/${encodeURIComponent(email)}`

  return {
    async subscribe(email) {
      const updated = await call('PATCH', contact(email), { unsubscribed: false })
      if (updated.status === 404) {
        const created = await call('POST', '/contacts', {
          email,
          unsubscribed: false,
          ...(segment && { segments: [{ id: segment }] }),
        })
        return created.ok
      }
      if (!updated.ok) return false
      if (!segment) return true
      const added = await call('POST', `${contact(email)}/segments/${encodeURIComponent(segment)}`)
      return added.ok
    },
    async unsubscribe(email) {
      const res = await call('PATCH', contact(email), { unsubscribed: true })
      return res.ok || res.status === 404
    },
    async remove(email) {
      const res = await call('DELETE', contact(email))
      return res.ok || res.status === 404
    },
  }
}
