import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

/*
 * Admin copy for these modules lives in src/i18n/ar.ts (P2-15a). Arabic is allowed in
 * comments only; a string literal with Arabic in it belongs in ar.ts. The site's name as
 * the password check matches it is data, not copy.
 */
const DATA = new Set(["'مواكب'", "'مُواكب'"])
const FILES = [
  'src/collections/Users.ts',
  'src/collections/ClassificationNodes.ts',
  'src/collections/NodeRelations.ts',
  'src/auth/passwordPolicy.ts',
]

const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')

describe('centralized admin strings', () => {
  it.each(FILES)('%s has no Arabic string literals', (file) => {
    const code = stripComments(readFileSync(join(process.cwd(), file), 'utf8'))
    const literals = code.match(/(['"`])(?:\\.|(?!\1).)*\1/g) ?? []
    const arabic = literals.filter((s) => /[\u0600-\u06FF]/.test(s) && !DATA.has(s))
    expect(arabic).toEqual([])
  })
})
