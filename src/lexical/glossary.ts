import { walkBody } from '@/lib/body/outline'

/**
 * Terms linked to the term base (P2-26): an inline block in the body that names a concept
 * (`MAC-…`) and the words the sentence uses for it. Readers get a link to the concept's page
 * with its definition on hover; a concept readers can't see (a draft) leaves the words as
 * plain text. The quality checklist (item 8) requires every linked concept to be active.
 */

export const GLOSSARY_BLOCK = 'glossaryTerm'

type Id = number | string

const idOf = (value: unknown): Id | null => {
  const id = value && typeof value === 'object' ? (value as { id?: unknown }).id : value
  return typeof id === 'number' || (typeof id === 'string' && id !== '') ? id : null
}

/** The concept a glossary term points to, whether populated or not. */
export const glossaryConceptId = (fields: Record<string, unknown> | undefined): Id | null =>
  idOf(fields?.concept)

/** Ids of the concepts a body links to, nested rich texts included, without repeats. */
export function linkedConceptIds(state: unknown): Id[] {
  const seen = new Set<string>()
  const ids: Id[] = []
  walkBody(state, (node) => {
    if (node.type !== 'inlineBlock' || node.fields?.blockType !== GLOSSARY_BLOCK) return
    const id = glossaryConceptId(node.fields)
    if (id == null || seen.has(String(id))) return
    seen.add(String(id))
    ids.push(id)
  })
  return ids
}
