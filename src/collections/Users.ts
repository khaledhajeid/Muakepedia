import type {
  Access,
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  CollectionConfig,
  FieldAccess,
  Where,
} from 'payload'
import { APIError, Forbidden } from 'payload'

import {
  activeUser,
  CAPABILITIES,
  hasRole,
  isSuperAdmin,
  relationId,
  ROLES,
  type Capability,
  type Role,
} from '@/access/roles'
import { checkPassword } from '@/auth/passwordPolicy'
import { resetTotpEndpoint } from '@/auth/resetTotp'
import type { User } from '@/payload-types'

/*
 * Staff accounts. Permissions (docs/PLAN.md, access matrix):
 * - Super Admin manages every account.
 * - An editor sees and edits themself and the reviewers they supervise; accounts an
 *   editor creates are always reviewers under that editor. Editors deactivate their
 *   reviewers rather than delete them.
 * - A reviewer sees and edits only their own account.
 * Role, capabilities and supervisor change only through a Super Admin.
 * An editor's `scopeNodes` are the subtrees they work in (src/access/scope.ts); only a
 * Super Admin assigns them, and only editors have them.
 */

const capabilityLabels: Record<Capability, string> = {
  knowledgeEngineer: 'مهندس معرفة',
}

const roleLabels: Record<Role, string> = {
  superAdmin: 'مدير عام',
  editor: 'محرر',
  reviewer: 'مراجع',
}

/** Rows the signed-in user may see or edit. */
const ownAccounts: Access = ({ req: { user } }) => {
  const u = activeUser(user)
  if (!u) return false
  if (u.role === 'superAdmin') return true
  const self: Where = { id: { equals: u.id } }
  if (u.role === 'editor') return { or: [self, { supervisor: { equals: u.id } }] }
  return self
}

const superAdminOnly: Access = ({ req: { user } }) => isSuperAdmin(user)
const superAdminField: FieldAccess = ({ req: { user } }) => isSuperAdmin(user)

/** Editors may submit these fields on create; the hook below overrides their values. */
const superAdminOrEditorField: FieldAccess = ({ req: { user } }) =>
  hasRole(user, 'superAdmin', 'editor')

/** Super Admin, or an editor (de)activating a reviewer they supervise. Nobody toggles themself. */
const canSetActive: FieldAccess<User> = ({ req: { user }, doc }) => {
  const u = activeUser(user)
  if (!u) return false
  if (doc && doc.id === u.id) return false
  if (u.role === 'superAdmin') return true
  return u.role === 'editor' && relationId(doc?.supervisor) === u.id
}

const activeSuperAdminsOtherThan = async (
  req: Parameters<CollectionBeforeDeleteHook>[0]['req'],
  id: number | string,
): Promise<number> => {
  const { totalDocs } = await req.payload.count({
    collection: 'users',
    where: {
      and: [
        { role: { equals: 'superAdmin' } },
        { active: { not_equals: false } },
        { id: { not_equals: id } },
      ],
    },
    overrideAccess: true,
    req,
  })
  return totalDocs
}

const LAST_SUPER_ADMIN = 'لا يمكن إزالة آخر مدير عام نشط.'

const enforceAccountRules: CollectionBeforeChangeHook<User> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (operation === 'create') {
    // The first account (create-first-user) is always the Super Admin.
    const { totalDocs } = await req.payload.count({
      collection: 'users',
      overrideAccess: true,
      req,
    })
    if (totalDocs === 0) return { ...data, role: 'superAdmin', active: true, supervisor: null }

    const creator = activeUser(req.user)
    if (creator?.role === 'editor') {
      return { ...data, role: 'reviewer', supervisor: creator.id, capabilities: [], scopeNodes: [] }
    }
  }

  // An editor managing a reviewer may only (de)activate it, never take over its login.
  const actor = activeUser(req.user)
  if (
    operation === 'update' &&
    actor?.role === 'editor' &&
    originalDoc &&
    originalDoc.id !== actor.id
  ) {
    const changesLogin =
      data.password !== undefined ||
      (data.email !== undefined && data.email !== originalDoc.email) ||
      (data.name !== undefined && (data.name ?? null) !== (originalDoc.name ?? null))
    if (changesLogin) throw new Forbidden(req.t)
  }

  if (operation === 'update' && originalDoc?.role === 'superAdmin') {
    const demoted = data.role !== undefined && data.role !== 'superAdmin'
    const deactivated = data.active === false
    if ((demoted || deactivated) && isSuperAdmin(req.user)) {
      if ((await activeSuperAdminsOtherThan(req, originalDoc.id)) === 0) {
        throw new APIError(LAST_SUPER_ADMIN, 400, null, true)
      }
    }
  }

  // Only reviewers have a supervisor, and only editors have scope nodes.
  const role = data.role ?? originalDoc?.role
  if (role && isSuperAdmin(req.user)) {
    return {
      ...data,
      ...(role !== 'reviewer' && { supervisor: null }),
      ...(role !== 'editor' && { scopeNodes: [] }),
    }
  }
  return data
}

const keepLastSuperAdmin: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const target = await req.payload.findByID({
    collection: 'users',
    id,
    depth: 0,
    overrideAccess: true,
    req,
  })
  if (target.role === 'superAdmin' && (await activeSuperAdminsOtherThan(req, id)) === 0) {
    throw new APIError(LAST_SUPER_ADMIN, 400, null, true)
  }
}

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: 'مستخدم', plural: 'المستخدمون' },
  admin: {
    useAsTitle: 'email',
    defaultColumns: ['email', 'name', 'role', 'active'],
  },
  auth: {
    // Payload's per-account lockout; payload-totp applies the same limit to 2FA codes.
    maxLoginAttempts: 5,
    lockTime: 15 * 60 * 1000,
    // Revocable server-side sessions (Payload default), four hours; the admin
    // refreshes the token while someone is active, so editing sessions don't drop.
    useSessions: true,
    tokenExpiration: 4 * 60 * 60,
    cookies: {
      sameSite: 'Lax',
      secure: process.env.NODE_ENV === 'production',
    },
  },
  endpoints: [resetTotpEndpoint],
  access: {
    admin: ({ req: { user } }) => Boolean(activeUser(user)),
    create: ({ req: { user } }) => hasRole(user, 'superAdmin', 'editor'),
    read: ownAccounts,
    update: ownAccounts,
    delete: superAdminOnly,
    unlock: superAdminOnly,
  },
  hooks: {
    beforeLogin: [
      ({ user }) => {
        if ((user as User).active === false) {
          throw new APIError(
            'هذا الحساب معطّل. تواصل مع المحرر المشرف أو المدير العام.',
            403,
            null,
            true,
          )
        }
        return user
      },
    ],
    beforeChange: [enforceAccountRules],
    beforeDelete: [keepLastSuperAdmin],
  },
  fields: [
    // Email comes from `auth`. Overriding `password` adds the staff policy; Payload runs
    // this validation on create, update and reset-password alike (collection hooks never
    // see the new password on reset, so a hook could not enforce it there).
    {
      name: 'password',
      label: 'كلمة المرور',
      type: 'text',
      hidden: true,
      // Never a column: Payload hashes the value into `hash`/`salt` and drops it.
      virtual: true,
      validate: (value: unknown, { data }: { data: Partial<User> }) => {
        if (typeof value !== 'string' || value === '') return true
        return checkPassword(value, data?.email) ?? true
      },
    },
    {
      name: 'name',
      label: 'الاسم',
      type: 'text',
    },
    {
      name: 'role',
      label: 'الدور',
      type: 'select',
      required: true,
      defaultValue: 'reviewer',
      options: ROLES.map((value) => ({ value, label: roleLabels[value] })),
      access: { create: superAdminOrEditorField, update: superAdminField },
      admin: { position: 'sidebar' },
    },
    {
      name: 'supervisor',
      label: 'المحرر المشرف',
      type: 'relationship',
      relationTo: 'users',
      filterOptions: { role: { equals: 'editor' } },
      access: { create: superAdminOrEditorField, update: superAdminField },
      admin: {
        position: 'sidebar',
        allowCreate: false,
        condition: (_, siblingData) => siblingData?.role === 'reviewer',
        description: 'المحرر الذي يعتمد تعديلات هذا المراجع.',
      },
      validate: (value: unknown, { siblingData }: { siblingData: Partial<User> }) =>
        siblingData?.role === 'reviewer' && !value ? 'يجب تحديد محرر مشرف للمراجع.' : true,
    },
    {
      name: 'scopeNodes',
      label: 'نطاق التحرير',
      type: 'relationship',
      relationTo: 'classification-nodes',
      hasMany: true,
      filterOptions: { status: { not_equals: 'archived' } },
      access: { create: superAdminField, update: superAdminField },
      admin: {
        position: 'sidebar',
        allowCreate: false,
        condition: (_, siblingData) => siblingData?.role === 'editor',
        description: 'فروع الشجرة التي ينشر فيها المحرر. يعمل مراجعوه في النطاق نفسه.',
      },
    },
    {
      name: 'capabilities',
      label: 'صلاحيات إضافية',
      type: 'select',
      hasMany: true,
      options: CAPABILITIES.map((value) => ({ value, label: capabilityLabels[value] })),
      access: { create: superAdminField, update: superAdminField },
      admin: {
        position: 'sidebar',
        description: 'مهندس المعرفة: قرارات الشجرة الصغرى وطابور مقترحات العُقد.',
      },
    },
    {
      name: 'active',
      label: 'الحساب نشط',
      type: 'checkbox',
      defaultValue: true,
      access: { create: superAdminOrEditorField, update: canSetActive },
      admin: {
        position: 'sidebar',
        description: 'الحساب المعطّل لا يستطيع الدخول، ولا تُحذف أعماله.',
      },
    },
    {
      name: 'totpReset',
      type: 'ui',
      admin: {
        position: 'sidebar',
        components: { Field: '/components/admin/ResetTotpButton#ResetTotpButton' },
      },
    },
  ],
}
