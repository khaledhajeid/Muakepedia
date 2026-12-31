import { resendAdapter } from '@payloadcms/email-resend'

/*
 * Payload's Resend adapter, with its failures told apart from a visitor's (P5-08). It throws the
 * status Resend answered (401 for a revoked key, 429 for a spent quota) as Payload's own refusals
 * do, so error reports left them out as «not allowed» (src/monitoring/report.ts), and a request
 * that sends an email could pass Resend's words on to whoever made it. Here it is a plain fault.
 */
export function resendEmail(args: Parameters<typeof resendAdapter>[0]) {
  const create = resendAdapter(args)
  return (...init: Parameters<typeof create>): ReturnType<typeof create> => {
    const adapter = create(...init)
    return {
      ...adapter,
      sendEmail: async (message) => {
        try {
          return await adapter.sendEmail(message)
        } catch (error) {
          throw new Error(error instanceof Error ? error.message : String(error))
        }
      },
    }
  }
}
