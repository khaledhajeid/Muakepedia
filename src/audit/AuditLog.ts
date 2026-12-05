import { after } from 'next/server'
import { createLocalReq, type Access, type CollectionConfig, type PayloadRequest } from 'payload'

import { isSuperAdmin } from '@/access/roles'
import { ar } from '@/i18n/ar'
import type { User } from '@/payload-types'

/*
 * The admin audit log (P1-16): one entry for every create, update, publish, unpublish and
 * delete in any collection, every change to a global (site pages and settings, P1-17), and for sign-ins, sign-outs, password resets, unlocks, invites
 * and 2FA resets. Each entry records what happened, to which document, by whom and when.
 *
 * - Entries are written only by the hooks in `./plugin.ts` and the auth endpoints; no one
 *   creates, edits or deletes them through the API, Super Admin included.
 * - An entry names the fields that changed, never their values, so the log holds no
 *   passwords, tokens or article text.
 * - The actor's email and the document's title are copied in, so an entry stays readable
 *   after the account or document is gone.
 * - Only Super Admin reads it (after 2FA, through payload-totp's access wrapper).
 */

export const AUDIT_SLUG = 'audit-log' as const

export const AUDIT_ACTIONS = [
  'create',
  'update',
  'publish',
  'unpublish',
  'delete',
  'login',
  'logout',
  'passwordReset',
  'unlock',
  'invite',
  'totpReset',
] as const
export type AuditAction = (typeof AUDIT_ACTIONS)[number]

const t = ar.audit
const never: Access = () => false
const TITLE_MAX = 200

export type AuditEntry = {
  action: AuditAction
  /** Collection slug of the document acted on. */
  entity: string
  docId?: number | string | null
  docTitle?: string | null
  /** Names of the top-level fields that changed (updates only). */
  fields?: string[] | null
  /** Who acted; defaults to the request's signed-in user. `null` is the system (scheduled jobs). */
  actor?: Pick<User, 'id' | 'email'> | null
}

const labelOf = (req: PayloadRequest, slug: string): string => {
  const label = (
    req.payload.collections as Record<string, { config: CollectionConfig } | undefined>
  )[slug]?.config.labels?.singular
  if (typeof label === 'string') return label
  const global = req.payload.config.globals.find((g) => g.slug === slug)?.label
  return typeof global === 'string' ? global : slug
}

const staffUser = (user: PayloadRequest['user']): Pick<User, 'id' | 'email'> | null =>
  user && user.collection === 'users' ? (user as User) : null

/** Appends an entry. Pass the operation's `req` so the entry shares its transaction. */
export async function recordAudit(req: PayloadRequest, entry: AuditEntry): Promise<void> {
  const actor = entry.actor === undefined ? staffUser(req.user) : entry.actor
  const entityLabel = labelOf(req, entry.entity)
  const docTitle = entry.docTitle ? String(entry.docTitle).slice(0, TITLE_MAX) : null
  await req.payload.create({
    collection: AUDIT_SLUG,
    data: {
      action: entry.action,
      entity: entry.entity,
      entityLabel,
      docId: entry.docId == null ? null : String(entry.docId),
      docTitle,
      changedFields: entry.fields?.length ? entry.fields : null,
      actor: actor?.id ?? null,
      // No one signed in: a scheduled job, a seed script or the first account's sign-up.
      actorEmail: actor?.email ?? t.system,
      summary: [t.actions[entry.action], entityLabel, docTitle].filter(Boolean).join(' — '),
    },
    depth: 0,
    overrideAccess: true,
    req,
  })
}

/**
 * For events that must not fail the operation they describe (sign-in, sign-out, password
 * reset, unlock). Payload runs their hooks inside the operation's transaction, where a failed
 * insert rolls the whole transaction back (the sign-in's new session with it), and a write on
 * a separate connection would wait on that transaction's lock on the account. So the entry is
 * written once the request is done: after the response inside a request, otherwise as soon
 * as the caller lets go. A broken log is reported, never allowed to lock everyone out.
 */
export function recordAuditSafely(req: PayloadRequest, entry: AuditEntry): Promise<void> {
  const actor = entry.actor === undefined ? staffUser(req.user) : entry.actor
  const write = async () => {
    try {
      await recordAudit(await createLocalReq({ context: {} }, req.payload), { ...entry, actor })
    } catch (err) {
      req.payload.logger.error({ err, msg: 'Audit entry failed', action: entry.action })
    }
  }
  try {
    after(write)
    return Promise.resolve()
  } catch {
    // Outside a request (Local API, scripts): run detached; `pending` lets tests wait for it.
    const running = write()
    pending.add(running)
    void running.finally(() => pending.delete(running))
    return Promise.resolve()
  }
}

const pending = new Set<Promise<void>>()

/** Waits for detached entries still being written (tests). */
export const auditSettled = async (): Promise<void> => {
  await Promise.all([...pending])
}

export const AuditLog: CollectionConfig = {
  slug: AUDIT_SLUG,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'summary',
    defaultColumns: ['createdAt', 'action', 'entityLabel', 'docTitle', 'actorEmail'],
    listSearchableFields: ['docTitle', 'actorEmail', 'docId'],
    description: t.description,
    hidden: ({ user }) => !isSuperAdmin(user as unknown as User),
  },
  defaultSort: '-createdAt',
  access: {
    read: ({ req }) => isSuperAdmin(req.user),
    create: never,
    update: never,
    delete: never,
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'action',
          label: t.action,
          type: 'select',
          required: true,
          index: true,
          options: AUDIT_ACTIONS.map((value) => ({ value, label: t.actions[value] })),
        },
        { name: 'entityLabel', label: t.entityLabel, type: 'text' },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'docTitle', label: t.docTitle, type: 'text' },
        { name: 'docId', label: t.docId, type: 'text', index: true },
      ],
    },
    {
      name: 'openDoc',
      type: 'ui',
      admin: { components: { Field: '/components/admin/AuditDocLink#AuditDocLink' } },
    },
    {
      name: 'changedFields',
      label: t.fields,
      type: 'json',
      admin: { condition: (data) => Array.isArray(data?.changedFields) },
    },
    {
      name: 'actor',
      label: t.actor,
      type: 'relationship',
      relationTo: 'users',
      index: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'actorEmail',
      label: t.actorEmail,
      type: 'text',
      admin: { position: 'sidebar' },
    },
    {
      name: 'entity',
      label: t.entity,
      type: 'text',
      required: true,
      index: true,
      admin: { position: 'sidebar' },
    },
    // Title for lists and relationship pickers, composed when the entry is written.
    { name: 'summary', type: 'text', admin: { hidden: true } },
  ],
}
