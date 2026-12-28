import { existsSync, globSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

/*
 * What a reader's browser downloads (P5-02). A client component brings every module it
 * imports, whole: one import of the admin's strings, or of the code that writes citations
 * (citeproc), costs every reader more than the rest of the page. Follows the imports of each
 * public client component and stops at neither. Types cost nothing and are left out.
 */
const SRC = join(process.cwd(), 'src')
const SERVER_ONLY = ['i18n/ar.ts', 'lib/cite/article.ts', 'lib/cite/apa.ts'].map((f) =>
  join(SRC, f),
)

function find(from: string, spec: string): string | null {
  if (!/^[@.]\.?\//.test(spec)) return null
  const base = spec.startsWith('@/') ? join(SRC, spec.slice(2)) : resolve(dirname(from), spec)
  return [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts')].find((f) => existsSync(f)) ?? null
}

function imports(file: string): string[] {
  const code = readFileSync(file, 'utf8')
  const specs: string[] = []
  for (const [, clause = '', spec] of code.matchAll(
    /^(?:import|export)\s+(?:([^'"]*?)\s+from\s+)?['"]([^'"]+)['"]/gm,
  )) {
    const names = /^\{([\s\S]*)\}$/
      .exec(clause)?.[1]
      ?.split(',')
      .filter((n) => n.trim())
    const typesOnly = /^type\b/.test(clause) || names?.every((n) => /^\s*type\s/.test(n))
    if (!typesOnly) specs.push(spec!)
  }
  return specs.map((s) => find(file, s)).filter((f): f is string => f !== null)
}

/** The first chain of imports from `entry` to a server-only module, or null. */
function chain(entry: string): string[] | null {
  const seen = new Set([entry])
  const queue = [[entry]]
  for (let path = queue.shift(); path; path = queue.shift()) {
    for (const next of imports(path.at(-1)!)) {
      if (SERVER_ONLY.includes(next)) return [...path, next].map((f) => f.slice(SRC.length + 1))
      // A server action's module stays on the server; the browser gets a reference.
      if (seen.has(next) || /^['"]use server/.test(readFileSync(next, 'utf8'))) continue
      seen.add(next)
      queue.push([...path, next])
    }
  }
  return null
}

const clients = globSync('{app,components}/**/*.tsx', { cwd: SRC })
  .filter((f) => !/\.test\.|\(payload\)|components\/admin\//.test(f))
  .map((f) => join(SRC, f))
  .filter((f) => /^['"]use client/.test(readFileSync(f, 'utf8')))

describe('what readers download', () => {
  it('finds the public client components', () => {
    expect(clients.length).toBeGreaterThan(15)
  })
  it.each(clients.map((f) => [f.slice(SRC.length + 1), f]))('%s stays light', (_, file) => {
    expect(chain(file)).toBeNull()
  })
})
