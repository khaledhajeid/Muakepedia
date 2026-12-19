/** A domain's id from a node's materialized path (`/3/17/42/` → 3). */
export const domainIdOf = (path: string | null | undefined): number | null => {
  const first = /^\/(\d+)\//.exec(path ?? '')?.[1]
  return first ? Number(first) : null
}
