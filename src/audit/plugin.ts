import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionAfterLoginHook,
  CollectionAfterLogoutHook,
  CollectionAfterOperationHook,
  CollectionBeforeChangeHook,
  CollectionBeforeOperationHook,
  CollectionConfig,
  CollectionSlug,
  Field,
  GlobalAfterChangeHook,
  GlobalConfig,
  Plugin,
} from 'payload'

import type { User } from '@/payload-types'

import { AUDIT_SLUG, AuditLog, recordAudit, recordAuditSafely, type AuditAction } from './AuditLog'

/*
 * Adds the audit log (./AuditLog.ts) and the hooks that write it to every collection in the
 * config. Must run before payload-totp so the log sits behind its 2FA access wrapper.
 *
 * - Autosaves are not logged (an article autosaves every two seconds); its manual saves,
 *   publishing and unpublishing are.
 * - An update that changes nothing worth naming (only bookkeeping such as a reset token or
 *   a timestamp) is not logged; actions with a meaning of their own log themselves.
 * - Entries are written inside the operation's transaction: a change that cannot be logged
 *   is rolled back. Sign-in and sign-out log on a best-effort basis instead.
 */

/**
 * Collections never logged: the log itself, the tree's change log (written by hooks) and the
 * link checker's results (rewritten nightly; what an editor approves there is logged on the
 * reference it changes).
 */
const NOT_AUDITED = new Set<string>([AUDIT_SLUG, 'node-changes', 'link-checks'])

/** Fields never named as changed: secrets, auth bookkeeping and timestamps. */
const IGNORED_FIELDS = new Set([
  'id',
  'createdAt',
  'updatedAt',
  '_status',
  'hash',
  'salt',
  'password',
  'resetPasswordToken',
  'resetPasswordExpiration',
  'loginAttempts',
  'lockUntil',
  'sessions',
  'totpSecret',
  '_verified',
  '_verificationToken',
  'apiKey',
  'apiKeyIndex',
])

/** Set per document by `beforeOperation`: how the update was asked for. */
const OPS = 'mk:audit:ops'
type OpFlags = { autosave: boolean; draft: boolean; password?: boolean; livePublished?: boolean }
const opKey = (slug: string, id: unknown) => `${slug}:${String(id)}`

/** Names of top-level fields that hold no stored data (`ui`, `virtual`), to skip in diffs. */
function storedFieldNames(fields: Field[]): Set<string> {
  const names = new Set<string>()
  for (const field of fields) {
    if ('name' in field && field.name) {
      if (field.type === 'ui' || ('virtual' in field && field.virtual)) continue
      names.add(field.name)
    } else if ('fields' in field && field.type !== 'array' && field.type !== 'group') {
      // Rows, collapsibles and unnamed tabs/groups keep their fields at the top level.
      for (const name of storedFieldNames(field.fields)) names.add(name)
    } else if (field.type === 'tabs') {
      for (const tab of field.tabs) {
        if ('name' in tab && tab.name) names.add(tab.name)
        else for (const name of storedFieldNames(tab.fields)) names.add(name)
      }
    }
  }
  return names
}

/** A populated document compares by its id, so depth differences are not changes. */
function normalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalize)
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>
    if ('id' in obj && 'createdAt' in obj) return obj.id
    return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, normalize(v)]))
  }
  return value ?? null
}

/** Top-level stored fields whose values differ between the two versions. */
export function changedFields(
  previous: Record<string, unknown> | undefined,
  next: Record<string, unknown>,
  stored: Set<string>,
): string[] {
  const changed: string[] = []
  for (const name of stored) {
    if (IGNORED_FIELDS.has(name) || !(name in next)) continue
    const before = JSON.stringify(normalize(previous?.[name]))
    const after = JSON.stringify(normalize(next[name]))
    if (before !== after) changed.push(name)
  }
  return changed
}

const titleOf = (collection: CollectionConfig, doc: Record<string, unknown>): string | null => {
  const key = collection.admin?.useAsTitle
  const value = key ? doc[key] : null
  return value == null || value === '' ? null : String(value)
}

const hasDrafts = (collection: CollectionConfig) =>
  Boolean(typeof collection.versions === 'object' && collection.versions?.drafts)

const hasAutosave = (collection: CollectionConfig) => {
  const drafts = typeof collection.versions === 'object' ? collection.versions?.drafts : null
  return Boolean(typeof drafts === 'object' && drafts?.autosave)
}

function withAuditHooks(collection: CollectionConfig): CollectionConfig {
  const stored = storedFieldNames(collection.fields)
  const drafts = hasDrafts(collection)
  const autosaves = hasAutosave(collection)
  const slug = collection.slug

  const noteOp: CollectionBeforeOperationHook = ({ args, operation, req }) => {
    if (operation !== 'update') return args
    const { id, autosave, draft } = args as { id?: unknown; autosave?: boolean; draft?: boolean }
    const ops = (req.context[OPS] ?? {}) as Record<string, OpFlags>
    ops[opKey(slug, id ?? '*')] = { autosave: Boolean(autosave), draft: Boolean(draft) }
    req.context[OPS] = ops
    return args
  }

  // An unpublish is a non-draft save of `_status: 'draft'` over a live row that was published.
  // `previousDoc` is the latest version, a draft whenever one is pending, so the live row's
  // status is read here, before the save replaces it.
  const noteLive: CollectionBeforeChangeHook = async ({ data, operation, originalDoc, req }) => {
    if (operation !== 'update' || data?._status !== 'draft' || originalDoc?.id == null) return data
    const ops = (req.context[OPS] ?? {}) as Record<string, OpFlags>
    const key = opKey(slug, originalDoc.id)
    const flags = ops[key] ?? ops[opKey(slug, '*')]
    if (!flags || flags.draft) return data
    const { docs } = await req.payload.find({
      collection: slug as CollectionSlug,
      where: { id: { equals: originalDoc.id } },
      draft: false,
      limit: 1,
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
      select: { _status: true } as never,
    })
    ops[key] = {
      ...flags,
      livePublished: (docs[0] as { _status?: string })?._status === 'published',
    }
    req.context[OPS] = ops
    return data
  }

  // Runs after field access, so a password the user may not set is already gone.
  const notePassword: CollectionBeforeChangeHook = ({ data, operation, originalDoc, req }) => {
    if (operation === 'update' && typeof data?.password === 'string' && data.password) {
      const ops = (req.context[OPS] ?? {}) as Record<string, OpFlags>
      const key = opKey(slug, originalDoc?.id)
      ops[key] = { ...(ops[key] ?? { autosave: false, draft: false }), password: true }
      req.context[OPS] = ops
    }
    return data
  }

  const afterChange: CollectionAfterChangeHook = async ({
    data,
    doc,
    previousDoc,
    operation,
    req,
  }) => {
    let action: AuditAction
    let fields: string[] | null = null
    if (operation === 'create') {
      action = drafts && doc._status === 'published' ? 'publish' : 'create'
    } else {
      const ops = (req.context[OPS] ?? {}) as Record<string, OpFlags>
      const flags = ops[opKey(slug, doc.id)] ?? ops[opKey(slug, '*')]
      delete ops[opKey(slug, doc.id)]
      // `autosave` comes from the request's query, so it is believed only for what an
      // autosave can be: a draft save in a collection that autosaves. Anything else is logged.
      const autosave = autosaves && flags?.autosave && flags.draft && doc._status !== 'published'
      if (autosave) return doc
      fields = changedFields(previousDoc, doc, stored)
      // Payload drops the new password before these hooks; `notePassword` saw it.
      if (flags?.password) fields.push('password')
      const wasPublished = flags?.livePublished ?? previousDoc?._status === 'published'
      // Publishing is asked for explicitly; a background write to a live document (a hook
      // keeping a mirror in sync) is an update, not a new publication.
      if (drafts && doc._status === 'published' && (data?._status === 'published' || !wasPublished))
        action = 'publish'
      else if (drafts && data?._status === 'draft' && !flags?.draft && wasPublished)
        action = 'unpublish'
      else if (fields.length === 0) return doc
      else action = 'update'
    }
    await recordAudit(req, {
      action,
      entity: slug,
      docId: doc.id,
      docTitle: titleOf(collection, doc),
      fields,
    })
    return doc
  }

  const afterDelete: CollectionAfterDeleteHook = async ({ doc, id, req }) => {
    await recordAudit(req, {
      action: 'delete',
      entity: slug,
      docId: id ?? doc?.id,
      docTitle: doc ? titleOf(collection, doc) : null,
    })
    return doc
  }

  const hooks = collection.hooks ?? {}
  const audited: CollectionConfig = {
    ...collection,
    hooks: {
      ...hooks,
      beforeOperation: [...(hooks.beforeOperation ?? []), noteOp],
      beforeChange: [...(hooks.beforeChange ?? []), ...(drafts ? [noteLive] : [])],
      afterChange: [...(hooks.afterChange ?? []), afterChange],
      afterDelete: [...(hooks.afterDelete ?? []), afterDelete],
    },
  }
  if (!collection.auth) return audited

  const account = (user: User) => ({
    entity: slug,
    docId: user.id,
    docTitle: user.email,
    actor: user,
  })
  const afterLogin: CollectionAfterLoginHook = async ({ req, user }) => {
    await recordAuditSafely(req, { action: 'login', ...account(user as User) })
    return user
  }
  const afterLogout: CollectionAfterLogoutHook = async ({ req }) => {
    if (req.user) await recordAuditSafely(req, { action: 'logout', ...account(req.user as User) })
  }
  // Password resets and unlocks write the account directly, past the change hooks.
  const afterOperation: CollectionAfterOperationHook = async ({ operation, args, req, result }) => {
    if (operation === 'resetPassword') {
      const user = (result as unknown as { user?: User } | undefined)?.user
      if (user) await recordAuditSafely(req, { action: 'passwordReset', ...account(user) })
    } else if (operation === 'unlock') {
      const email = (args as { data?: { email?: string } }).data?.email ?? null
      await recordAuditSafely(req, { action: 'unlock', entity: slug, docTitle: email })
    }
    return result
  }

  audited.hooks = {
    ...audited.hooks,
    beforeChange: [...(audited.hooks?.beforeChange ?? []), notePassword],
    afterLogin: [...(hooks.afterLogin ?? []), afterLogin],
    afterLogout: [...(hooks.afterLogout ?? []), afterLogout],
    afterOperation: [...(hooks.afterOperation ?? []), afterOperation],
  }
  return audited
}

/** Globals (site pages and settings): every save that changes something, and publishing. */
function withGlobalAuditHooks(global: GlobalConfig): GlobalConfig {
  const stored = storedFieldNames(global.fields)
  const drafts = Boolean(typeof global.versions === 'object' && global.versions?.drafts)
  const afterChange: GlobalAfterChangeHook = async ({ data, doc, previousDoc, req }) => {
    const fields = changedFields(previousDoc, doc, stored)
    const publish = drafts && doc._status === 'published' && data?._status === 'published'
    if (!publish && fields.length === 0) return doc
    await recordAudit(req, {
      action: publish ? 'publish' : 'update',
      entity: global.slug,
      docTitle: typeof global.label === 'string' ? global.label : global.slug,
      fields,
    })
    return doc
  }
  const hooks = global.hooks ?? {}
  return {
    ...global,
    hooks: { ...hooks, afterChange: [...(hooks.afterChange ?? []), afterChange] },
  }
}

export const auditLog = (): Plugin => (config) => ({
  ...config,
  globals: (config.globals ?? []).map(withGlobalAuditHooks),
  collections: [
    ...(config.collections ?? []).map((c) => (NOT_AUDITED.has(c.slug) ? c : withAuditHooks(c))),
    AuditLog,
  ],
})
