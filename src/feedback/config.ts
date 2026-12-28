/*
 * Cloudflare Turnstile keys for the feedback endpoint (P4-01), the contact form (P4-03) and the
 * newsletter (P4-05). A form is offered only when both are set, so readers never meet a form that cannot be sent; without them the endpoint
 * refuses everything. Cloudflare's test keys (docs/OPERATIONS.md) serve development and CI.
 */
export type TurnstileKeys = { siteKey: string; secret: string }

export function turnstileKeys(): TurnstileKeys | null {
  const siteKey = process.env.TURNSTILE_SITE_KEY?.trim()
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim()
  return siteKey && secret ? { siteKey, secret } : null
}

/** The site key the page hands the form; none while feedback is closed. */
export const feedbackSiteKey = (): string | undefined => turnstileKeys()?.siteKey

/** The site key the contact page hands its form; none, and no form, while it is closed. */
export const contactSiteKey = (): string | undefined => turnstileKeys()?.siteKey

/**
 * The site key the newsletter forms take (P4-05); none, and no form, until Turnstile and
 * Resend are both configured, since a confirmation that cannot be emailed subscribes nobody.
 */
export const newsletterSiteKey = (): string | undefined =>
  process.env.RESEND_API_KEY && process.env.PAYLOAD_SECRET ? turnstileKeys()?.siteKey : undefined
