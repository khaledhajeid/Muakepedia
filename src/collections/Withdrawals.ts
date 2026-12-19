import { sql } from '@payloadcms/db-postgres'
import type {
  Access,
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  CollectionConfig,
  FieldAccess,
  PayloadRequest,
} from 'payload'
import { ValidationError } from 'payload'

import { activeUser, isSuperAdmin, relationId } from '@/access/roles'
import { verifiedOrServer, verifiedStaff } from '@/access/tree'
import { logDecision } from '@/collections/EditorialDecisions'
import { ar } from '@/i18n/ar'
import { execute } from '@/lib/sql'
import type { ArticleWithdrawal as Withdrawal } from '@/payload-types'
import { syncWithdrawal } from '@/search/sync'

/*
 * Withdrawn articles (P2-20; Doc 2 §9.3, COPE retraction guidelines). Withdrawal is not
 * archiving: the article's addresses stay live and show a withdrawal notice (reason, date)
 * instead of redirecting; its text leaves the site and search (Articles' public read
 * excludes the `withdrawn` stage) and is kept, whole, for staff.
 *
 * - Decided by the scientific editor with the Super Admin: the Super Admin records it,
 *   naming the editor; the server sets who recorded it and when.
 * - One record per article, never changed or removed: the record is the notice. Audited
 *   like every collection (src/audit), and entered in the editorial decision log (P2-25).
 * - Readers see the article, reason and date; the names and the internal note are staff's.
 */

export const WITHDRAWALS_SLUG = 'article-withdrawals' as const

const t = ar.withdrawals

const superAdmin: Access = async (args) =>
  isSuperAdmin(args.req.user) && (await verifiedOrServer(args))
const staffOnly: FieldAccess = ({ req }) => verifiedStaff({ req })
const never = () => false

const fail = (req: PayloadRequest, path: string, message: string): never => {
  throw new ValidationError({ collection: WITHDRAWALS_SLUG, errors: [{ path, message }], req })
}

/** Whether an article has been withdrawn. */
export async function isWithdrawn(req: PayloadRequest, articleId: number): Promise<boolean> {
  const { totalDocs } = await req.payload.count({
    collection: WITHDRAWALS_SLUG,
    where: { article: { equals: articleId } },
    overrideAccess: true,
    req,
  })
  return totalDocs > 0
}

const recordWithdrawal: CollectionBeforeChangeHook<Withdrawal> = async ({
  data,
  operation,
  req,
}) => {
  if (operation !== 'create') return data
  const articleId = relationId(data.article ?? null)
  const live =
    articleId == null
      ? null
      : await req.payload
          .findByID({
            collection: 'articles',
            id: articleId,
            depth: 0,
            draft: false,
            overrideAccess: true,
            req,
            select: { _status: true, archived: true },
          })
          .catch(() => null)
  if (!live || live._status !== 'published' || live.archived) {
    fail(req, 'article', t.errors.notLive)
  }
  if (await isWithdrawn(req, articleId!)) fail(req, 'article', t.errors.already)

  const editorId = relationId(data.scientificEditor ?? null)
  const editor =
    editorId == null
      ? null
      : await req.payload
          .findByID({ collection: 'users', id: editorId, depth: 0, overrideAccess: true, req })
          .catch(() => null)
  if (!editor || editor.active === false || !['editor', 'superAdmin'].includes(editor.role ?? '')) {
    fail(req, 'scientificEditor', t.errors.editor)
  }

  return {
    ...data,
    reason: data.reason?.trim(),
    internalNote: data.internalNote?.trim() || null,
    withdrawnAt: new Date().toISOString(),
    decidedBy: activeUser(req.user)?.id ?? null,
  }
}

/**
 * Marks the article withdrawn on its live row and its latest version: readers lose it at
 * once, and the admin shows the article as withdrawn. Nothing else in it changes.
 */
const markArticle: CollectionAfterChangeHook<Withdrawal> = async ({ doc, operation, req }) => {
  if (operation !== 'create') return doc
  const id = relationId(doc.article)
  await execute(req, sql`UPDATE "articles" SET "stage" = 'withdrawn' WHERE "id" = ${id}`)
  await execute(
    req,
    sql`UPDATE "_articles_v" SET "version_stage" = 'withdrawn'
        WHERE "parent_id" = ${id} AND "latest" = true`,
  )
  // The decision log (P2-25): the scientific editor's decision, taken with the Super Admin.
  const article = await req.payload.findByID({
    collection: 'articles',
    id: id!,
    depth: 0,
    overrideAccess: true,
    req,
    select: { code: true, titleAr: true },
  })
  await logDecision(req, {
    kind: 'withdrawal',
    summary: ar.decisions.auto.withdrawal(article.code ?? article.titleAr),
    article: id,
    decision: ar.decisions.auto.withdrawalDecision,
    rationale: doc.reason,
    note: doc.internalNote ?? null,
    decidedBy: relationId(doc.scientificEditor)!,
    decidedAt: doc.withdrawnAt ?? new Date().toISOString(),
    withdrawal: doc.id,
  })
  return doc
}

export const Withdrawals: CollectionConfig = {
  slug: WITHDRAWALS_SLUG,
  labels: { singular: t.singular, plural: t.plural },
  admin: {
    useAsTitle: 'reason',
    defaultColumns: ['article', 'reason', 'withdrawnAt'],
    description: t.description,
  },
  // Notices are public; only the Super Admin records one, and nobody changes or removes it.
  access: { read: () => true, create: superAdmin, update: never, delete: never },
  custom: { totp: { disableAccessWrapper: { read: true } } },
  hooks: { beforeChange: [recordWithdrawal], afterChange: [markArticle, syncWithdrawal] },
  fields: [
    {
      name: 'article',
      label: t.article,
      type: 'relationship',
      relationTo: 'articles',
      required: true,
      unique: true,
      index: true,
      filterOptions: {
        and: [
          { _status: { equals: 'published' } },
          { archived: { not_equals: true } },
          { stage: { not_equals: 'withdrawn' } },
        ],
      },
      admin: { description: t.articleHint, allowCreate: false },
    },
    {
      name: 'reason',
      label: t.reason,
      type: 'textarea',
      required: true,
      admin: { description: t.reasonHint },
    },
    {
      name: 'scientificEditor',
      label: t.scientificEditor,
      type: 'relationship',
      relationTo: 'users',
      required: true,
      access: { read: staffOnly },
      filterOptions: {
        and: [{ role: { in: ['editor', 'superAdmin'] } }, { active: { not_equals: false } }],
      },
      admin: { description: t.scientificEditorHint, allowCreate: false },
    },
    {
      name: 'internalNote',
      label: t.internalNote,
      type: 'textarea',
      access: { read: staffOnly },
      admin: { description: t.internalNoteHint },
    },
    {
      name: 'withdrawnAt',
      label: t.withdrawnAt,
      type: 'date',
      index: true,
      access: { create: never, update: never },
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => Boolean(data?.withdrawnAt),
      },
    },
    {
      name: 'decidedBy',
      label: t.decidedBy,
      type: 'relationship',
      relationTo: 'users',
      access: { read: staffOnly, create: never, update: never },
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => Boolean(data?.withdrawnAt),
      },
    },
  ],
}
