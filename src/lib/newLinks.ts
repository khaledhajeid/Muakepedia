import type { CollectionSlug, PayloadRequest, Where } from 'payload'

type Id = number | { id: number } | { value: number } | null | undefined

const idOf = (v: Id): number | null =>
  v == null ? null : typeof v === 'object' ? ('id' in v ? v.id : v.value) : v

const idsOf = (value: unknown): number[] =>
  (Array.isArray(value) ? value : [value])
    .map((v) => idOf(v as Id))
    .filter((v): v is number => v != null)

type Options = {
  req: PayloadRequest
  previousValue?: unknown
  required?: boolean
  overrideAccess?: boolean
  event?: 'onChange' | 'submit'
}

/**
 * A relationship validator that applies the field's `filterOptions` to the links this save
 * adds, not to those already stored. Payload's own check re-reads every stored link with the
 * caller's access on each save, so a link that was valid when made (a reviewer since
 * deactivated, a concept since merged, an account another editor can't read) would make the
 * document impossible to save again — a correction included. The picker still offers only
 * what the filter allows.
 */
export const newLinksMeet =
  (collection: CollectionSlug, filter: Where) =>
  async (value: unknown, { req, previousValue, required, overrideAccess, event }: Options) => {
    const ids = idsOf(value)
    if (!ids.length) return required ? req.t('validation:required') : true
    if (event === 'onChange') return true
    const before = new Set(idsOf(previousValue))
    const added = [...new Set(ids.filter((id) => !before.has(id)))]
    if (!added.length) return true
    const { totalDocs } = await req.payload.count({
      collection,
      where: { and: [{ id: { in: added } }, filter] },
      overrideAccess: overrideAccess ?? false,
      req,
    })
    return totalDocs === added.length || req.t('validation:invalidSelection')
  }
