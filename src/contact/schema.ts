import { z } from 'zod'

import { CONTACT_EMAIL, CONTACT_LIMITS as L, isRecipientValue } from '@/lib/contact'
import { TOKEN_MAX } from '@/feedback/turnstile'

/*
 * What the contact endpoint accepts (P4-03), checked again on the server whatever the form did.
 * The rules are the form's (`checkContact`), so a message the form lets through is never refused
 * here. The subject goes into an email's subject line: any line break in it becomes a space.
 * Unknown keys are dropped.
 */
const text = (max: number) => z.string().trim().max(max)

export const contactInput = z.object({
  to: z.string().trim().refine(isRecipientValue),
  name: text(L.name).min(1),
  // Lowercased, so the auto-reply's daily limit counts one address however it is typed.
  email: text(L.email)
    .regex(CONTACT_EMAIL)
    .transform((e) => e.toLowerCase()),
  subject: text(L.subject)
    .min(1)
    .transform((s) => s.replace(/[\r\n\u2028\u2029]+/g, ' ')),
  message: text(L.message).min(1),
  token: z.string().min(1).max(TOKEN_MAX),
})

export type ContactInput = z.infer<typeof contactInput>
