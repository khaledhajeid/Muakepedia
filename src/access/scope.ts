import type { Access, PayloadRequest, Where } from 'payload'

import { activeUser, relationId } from './roles'

/*
 * Editor scope over the classification tree (docs/PLAN.md §3.1, §8).
 *
 * Every ClassificationNode stores a materialized path of its ancestor-or-self ids,
 * root first, delimited on both sides: `/3/17/42/` is node 42 under 17 under 3.
 * Node ids are unique and each node has exactly one parent, so "node N is inside the
 * subtree of S" is exactly "N's path contains `/S/`". The same test runs in memory
 * (`inSubtree`) and as a database filter (`scopeWhere`), so UI checks and query
 * constraints cannot drift apart.
 *
 * An editor's scope is the union of the subtrees under their `scopeNodes`.
 * A reviewer works inside their supervising editor's scope; with no active editor
 * supervisor, they have no scope at all.
 */

export type NodeId = number
type Rel = NodeId | { id: NodeId } | null | undefined

/** Structural view of a staff user; satisfied by the generated `User` type. */
export type ScopedUser = {
  id: NodeId
  role: 'superAdmin' | 'editor' | 'reviewer'
  active?: boolean | null
  supervisor?: Rel | (Partial<ScopedUser> & { id: NodeId })
  scopeNodes?: Rel[] | null
}

const PATH = /^\/(?:\d+\/)+$/

export const isNodePath = (path: unknown): path is string =>
  typeof path === 'string' && PATH.test(path)

/** `[3, 17, 42]` → `/3/17/42/` */
export function toNodePath(ids: readonly NodeId[]): string {
  if (ids.length === 0 || !ids.every((id) => Number.isInteger(id) && id > 0)) {
    throw new Error(`Invalid node path ids: ${JSON.stringify(ids)}`)
  }
  return `/${ids.join('/')}/`
}

/** `/3/17/42/` → `[3, 17, 42]`; throws on anything malformed. */
export function parseNodePath(path: string): NodeId[] {
  if (!isNodePath(path)) throw new Error(`Invalid node path: ${JSON.stringify(path)}`)
  return path.slice(1, -1).split('/').map(Number)
}

/** Path of a new child under `parentPath`. */
export const childPath = (parentPath: string, childId: NodeId): string =>
  toNodePath([...parseNodePath(parentPath), childId])

/** True when the node at `nodePath` is `rootId` itself or one of its descendants. */
export function inSubtree(nodePath: string | null | undefined, rootId: NodeId): boolean {
  return isNodePath(nodePath) && nodePath.includes(`/${rootId}/`)
}

/** Unique scope root ids from a user's `scopeNodes`, populated or not. */
export function scopeRootIds(scopeNodes: ScopedUser['scopeNodes']): NodeId[] {
  const ids = (scopeNodes ?? []).map((n) => relationId(n)).filter((id): id is NodeId => id != null)
  return [...new Set(ids)]
}

/** In-memory check: is `nodePath` inside any of the given scope roots? */
export const inScope = (nodePath: string | null | undefined, roots: readonly NodeId[]): boolean =>
  roots.some((root) => inSubtree(nodePath, root))

/**
 * Database filter equivalent of `inScope` on `field` (a node path, or e.g.
 * `primaryNode.path` on articles). No roots means no rows: returns `false`.
 */
export function scopeWhere(roots: readonly NodeId[], field = 'path'): Where | false {
  if (roots.length === 0) return false
  const clauses: Where[] = roots.map((root) => ({ [field]: { contains: `/${root}/` } }))
  return clauses.length === 1 ? clauses[0] : { or: clauses }
}

/** A reviewer under this editor: active, role reviewer, supervisor is the editor. */
export function reviewerOfEditor(
  reviewer: ScopedUser | null | undefined,
  editorId: NodeId,
): boolean {
  return (
    !!reviewer &&
    reviewer.role === 'reviewer' &&
    reviewer.active !== false &&
    relationId(reviewer.supervisor as Rel) === editorId
  )
}

export type Scope = { all: true } | { all: false; roots: NodeId[] }
const NO_SCOPE: Scope = { all: false, roots: [] }

/** Loads a supervisor by id (depth 0, access overridden). Injected for testability. */
export type LoadUser = (id: NodeId) => Promise<ScopedUser | null>

/**
 * The tree scope a user acts in. Super Admin: everything. Editor: their scope roots.
 * Reviewer: their supervising editor's roots, if that editor is active.
 */
export async function resolveScope(
  user: ScopedUser | null | undefined,
  loadUser: LoadUser,
): Promise<Scope> {
  if (!user || user.active === false) return NO_SCOPE
  if (user.role === 'superAdmin') return { all: true }
  if (user.role === 'editor') return { all: false, roots: scopeRootIds(user.scopeNodes) }

  const supervisorId = relationId(user.supervisor as Rel)
  if (supervisorId == null) return NO_SCOPE
  const supervisor = await loadUser(supervisorId)
  if (!supervisor || supervisor.role !== 'editor' || supervisor.active === false) return NO_SCOPE
  return { all: false, roots: scopeRootIds(supervisor.scopeNodes) }
}

/** `resolveScope` for a request: loads the supervisor via the Local API, cached per request. */
export async function scopeForRequest(req: PayloadRequest): Promise<Scope> {
  const user = activeUser(req.user) as ScopedUser | null
  if (!user) return NO_SCOPE
  const cacheKey = `mk:scope:${user.id}`
  const cached = req.context[cacheKey] as Scope | undefined
  if (cached) return cached

  const scope = await resolveScope(user, async (id) => {
    try {
      return (await req.payload.findByID({
        collection: 'users',
        id,
        depth: 0,
        overrideAccess: true,
        req,
      })) as unknown as ScopedUser
    } catch {
      return null
    }
  })
  req.context[cacheKey] = scope
  return scope
}

/** Payload access result for a scope: `true` for everything, a filter, or `false`. */
export const scopeAccessResult = (scope: Scope, field = 'path'): boolean | Where =>
  scope.all ? true : scopeWhere(scope.roots, field)

/**
 * Access function limiting rows to the caller's tree scope via `field`.
 * Roles listed in `roles` pass through the scope filter; everyone else is refused.
 */
export function scopedAccess(
  field = 'path',
  roles: readonly ScopedUser['role'][] = ['superAdmin', 'editor', 'reviewer'],
): Access {
  return async ({ req }) => {
    const user = activeUser(req.user) as ScopedUser | null
    if (!user || !roles.includes(user.role)) return false
    return scopeAccessResult(await scopeForRequest(req), field)
  }
}
