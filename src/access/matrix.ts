import { type Capability } from './roles'
import { inScope, reviewerOfEditor, type Scope, type ScopedUser } from './scope'

/*
 * The permission matrix of docs/PLAN.md §8 as one pure decision function. Collection
 * access functions (articles, tree, feedback, site pages) call `can` for document-level
 * decisions and `scopeAccessResult` for list filters, so both follow the same table.
 *
 * | Action               | Super Admin | Editor                    | Reviewer                    |
 * | -------------------- | ----------- | ------------------------- | --------------------------- |
 * | article.draft        | ✓           | in scope                  | in supervisor's scope       |
 * | article.publish      | ✓           | in scope                  | ✗                           |
 * | article.archive      | ✓           | in scope                  | ✗                           |
 * | article.hardDelete   | ✓           | ✗                         | ✗                           |
 * | article.feature      | ✓           | in scope                  | ✗                           |
 * | revision.approve     | ✓           | own reviewers', in scope  | ✗                           |
 * | media.upload         | ✓           | ✓                         | ✓ (pending review)          |
 * | tree.propose         | ✓           | ✓                         | ✓                           |
 * | tree.minor           | ✓           | knowledge engineer        | knowledge engineer          |
 * | tree.major           | ✓           | ✗                         | ✗                           |
 * | feedback.read        | ✓           | in scope                  | ✗                           |
 * | site.manage          | ✓           | ✗                         | ✗                           |
 */

export const ACTIONS = [
  'article.draft',
  'article.publish',
  'article.archive',
  'article.hardDelete',
  'article.feature',
  'revision.approve',
  'media.upload',
  'tree.propose',
  'tree.minor',
  'tree.major',
  'feedback.read',
  'site.manage',
] as const
export type Action = (typeof ACTIONS)[number]

export type MatrixUser = ScopedUser & { capabilities?: Capability[] | null }

export type Context = {
  /** The caller's resolved scope (`resolveScope` / `scopeForRequest`). */
  scope: Scope
  /** Materialized path of the node the document is primarily placed under. */
  nodePath?: string | null
  /** For `revision.approve`: the reviewer who submitted the revision. */
  submitter?: ScopedUser | null
}

const inCtxScope = ({ scope, nodePath }: Context) => scope.all || inScope(nodePath, scope.roots)

export function can(user: MatrixUser | null | undefined, action: Action, ctx: Context): boolean {
  if (!user || user.active === false) return false
  if (user.role === 'superAdmin') return true

  const isEditor = user.role === 'editor'
  const knowledgeEngineer = Boolean(user.capabilities?.includes('knowledgeEngineer'))

  switch (action) {
    case 'article.draft':
      return inCtxScope(ctx)
    case 'article.publish':
    case 'article.archive':
    case 'article.feature':
    case 'feedback.read':
      return isEditor && inCtxScope(ctx)
    case 'revision.approve':
      return isEditor && reviewerOfEditor(ctx.submitter, user.id) && inCtxScope(ctx)
    case 'media.upload':
    case 'tree.propose':
      return true
    case 'tree.minor':
      return knowledgeEngineer
    case 'article.hardDelete':
    case 'tree.major':
    case 'site.manage':
      return false
  }
}
