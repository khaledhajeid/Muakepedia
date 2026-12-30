import { defaultLoggerOptions, type Config } from 'payload'

import { report } from './report'

const ERROR = 50

/** What pino was called with: `(message)`, `({ err, msg })` or `({ err }, message)`. */
export function reportLogged(args: readonly unknown[], level: number): void {
  if (level < ERROR) return
  const [first, second] = args
  const fields = (typeof first === 'object' ? first : null) as {
    err?: unknown
    msg?: unknown
  } | null
  const message = [first, fields?.msg, second].find((v): v is string => typeof v === 'string')
  // Only these two: the other fields of a line may hold ids and addresses.
  report(fields instanceof Error ? fields : fields?.err, message)
}

/** Payload's own logger, unchanged, with every error it writes reported as well (P5-07). */
export const logger: Config['logger'] = {
  destination: defaultLoggerOptions,
  options: {
    hooks: {
      logMethod(args, method, level) {
        reportLogged(args, level)
        return method.apply(this, args)
      },
    },
  },
}
