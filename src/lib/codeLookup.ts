import type { Payload } from 'payload'

import { loadDossierPage } from '@/dossiers/page'
import { loadConceptPage } from '@/terminology/page'

import { publicPaths } from './publicPaths'
import { resolveArticleCode, resolveNodeCode } from './redirects'

/** An article, node, concept, term or dossier code, typed whole («maa-000012» too). */
const ENTRY_CODE = /^MA[AKCDT]-[A-Z0-9]+$/

/**
 * The page of the entry whose code the reader typed into search, read as a visitor; null
 * when the words are no code or no entry readers can see has it (P3-21). Asked of the
 * database, not the search index, so a pasted code reaches its entry even while the
 * search server is away or behind.
 */
export async function entryHrefForCode(payload: Payload, q: string): Promise<string | null> {
  const code = q.trim().toUpperCase()
  if (!ENTRY_CODE.test(code)) return null
  switch (code.slice(0, 3)) {
    case 'MAA': {
      const found = await resolveArticleCode(payload, code)
      return found.kind === 'redirect' ? found.to : null
    }
    case 'MAK': {
      const found = await resolveNodeCode(payload, code)
      if (found.kind === 'node') return publicPaths.node(code)
      return found.kind === 'redirect' ? found.to : null
    }
    case 'MAC':
    case 'MAT':
      return (await loadConceptPage(payload, code)) ? publicPaths.concept(code) : null
    case 'MAD':
      return (await loadDossierPage(payload, code)) ? publicPaths.dossier(code) : null
    default:
      return null
  }
}
