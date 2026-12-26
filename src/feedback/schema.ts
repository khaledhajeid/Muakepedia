import { z } from 'zod'

import { VERSION_PATTERN } from '@/editorial/versions'
import { EMAIL, FEEDBACK_KINDS, SUGGESTION_LIMITS as L } from '@/lib/feedback'

import { TOKEN_MAX } from './turnstile'

/*
 * What the endpoint accepts, checked again on the server whatever the form did. The rules are
 * the form's (`checkSuggestion`): the same limits and email shape, so a message the form lets
 * through is never refused here. Unknown keys are dropped.
 */
const text = (max: number) => z.string().trim().max(max)

export const feedbackInput = z.object({
  kind: z.enum(FEEDBACK_KINDS),
  // The article code's shape (`MAA-` and six or more digits), capped.
  article: z.string().regex(/^MAA-\d{6,10}$/),
  // A fixed version read, or empty for an article published before versions existed.
  version: z.union([z.literal(''), z.string().regex(VERSION_PATTERN)]),
  name: text(L.name).min(1),
  email: text(L.email).regex(EMAIL),
  suggestion: text(L.suggestion).min(1),
  quote: text(L.quote),
  token: z.string().min(1).max(TOKEN_MAX),
})

export type FeedbackInput = z.infer<typeof feedbackInput>
