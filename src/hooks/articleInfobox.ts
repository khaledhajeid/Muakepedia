import type { CollectionBeforeChangeHook, PayloadRequest } from 'payload'
import { ValidationError } from 'payload'

import { relationId } from '@/access/roles'
import { parseNodePath } from '@/access/scope'
import { ar } from '@/i18n/ar'
import { checkRows, type InfoboxFieldSpec, type InfoboxRow, type RowError } from '@/lib/infobox'
import type { Article } from '@/payload-types'

import { publishes } from './publishing'

/*
 * The article's infobox against its template (P2-08, src/lib/infobox.ts):
 * - with no template chosen, the article takes the one its primary node uses, its own or the
 *   nearest ancestor's;
 * - every row names one of the template's properties, once, with a value of that property's
 *   kind (normalized as stored); a node row names an approved node in the tree;
 * - publishing needs every required property filled.
 * Rows without a template are refused, so the card never shows unchecked lines.
 */

const t = ar.infoboxes
const errors = ar.articles.errors

const ROW_MESSAGES: Record<RowError['error'], string> = {
  unknownKey: t.errors.unknownKey,
  duplicate: t.errors.duplicateRow,
  empty: t.errors.empty,
  tooLong: t.errors.tooLong,
  tooManyItems: t.errors.tooManyItems,
  itemTooLong: t.errors.itemTooLong,
  year: t.errors.year,
  authority: t.errors.authorityValue,
  node: t.errors.node,
  formula: t.errors.formula,
}

/** The template a node's articles take: the node's own, else its nearest ancestor's. */
export async function templateForNode(req: PayloadRequest, nodeId: number): Promise<number | null> {
  const node = await req.payload
    .findByID({
      collection: 'classification-nodes',
      id: nodeId,
      depth: 0,
      overrideAccess: true,
      req,
      select: { path: true },
    })
    .catch(() => null)
  const chain = node?.path ? parseNodePath(node.path) : [nodeId]
  const { docs } = await req.payload.find({
    collection: 'classification-nodes',
    where: { and: [{ id: { in: chain } }, { infoboxTemplate: { exists: true } }] },
    depth: 0,
    limit: chain.length,
    pagination: false,
    overrideAccess: true,
    req,
    select: { infoboxTemplate: true },
  })
  const byId = new Map(docs.map((d) => [d.id, relationId(d.infoboxTemplate)]))
  for (const id of [...chain].reverse()) {
    const template = byId.get(id)
    if (template != null) return template
  }
  return null
}

const loadFields = async (req: PayloadRequest, id: number): Promise<InfoboxFieldSpec[] | null> => {
  try {
    const doc = await req.payload.findByID({
      collection: 'infobox-templates',
      id,
      depth: 0,
      overrideAccess: true,
      req,
    })
    return (doc.fields ?? []) as InfoboxFieldSpec[]
  } catch {
    return null
  }
}

export const checkInfobox: CollectionBeforeChangeHook<Article> = async ({
  data,
  originalDoc,
  req,
}) => {
  const fail = (path: string, message: string): never => {
    throw new ValidationError({ collection: 'articles', errors: [{ path, message }], req })
  }
  const out: Partial<Article> = { ...data }

  let templateId = relationId(
    'infoboxTemplate' in data ? data.infoboxTemplate : originalDoc?.infoboxTemplate,
  )
  const nodeId = relationId(data.primaryNode ?? originalDoc?.primaryNode)
  if (templateId == null && nodeId != null) {
    templateId = await templateForNode(req, nodeId)
    if (templateId != null) out.infoboxTemplate = templateId
  }

  const rows = (data.infobox ?? originalDoc?.infobox ?? []) as InfoboxRow[]
  const publish = publishes(data, req)
  if (templateId == null) {
    if (rows.length) fail('infoboxTemplate', errors.infoboxNoTemplate)
    return out
  }
  if (!rows.length && !publish) return out

  const fields = await loadFields(req, templateId)
  if (!fields) return fail('infoboxTemplate', errors.infoboxNoTemplate)
  const checked = checkRows(fields, rows)

  const problems = checked.errors.map(({ index, field, error }) => ({
    path: `infobox.${index}.${field}`,
    message: ROW_MESSAGES[error],
  }))
  const nodeRows = checked.rows
    .map((row, index) => ({ row, index }))
    .filter(
      ({ row, index }) =>
        fields.find((f) => f.key === row.key)?.kind === 'node' &&
        !problems.some((p) => p.path.startsWith(`infobox.${index}.`)),
    )
  if (nodeRows.length) {
    const codes = [...new Set(nodeRows.map(({ row }) => String(row.value)))]
    const { docs } = await req.payload.find({
      collection: 'classification-nodes',
      where: { and: [{ code: { in: codes } }, { status: { equals: 'approved' } }] },
      depth: 0,
      limit: codes.length,
      pagination: false,
      overrideAccess: true,
      req,
      select: { code: true },
    })
    const known = new Set(docs.map((d) => d.code))
    for (const { row, index } of nodeRows) {
      if (!known.has(String(row.value))) {
        problems.push({ path: `infobox.${index}.value`, message: errors.infoboxNode })
      }
    }
  }
  if (publish && checked.missing.length) {
    problems.push({
      path: 'infobox',
      message: errors.infoboxMissing(checked.missing.map((f) => f.label).join('، ')),
    })
  }
  if (problems.length) throw new ValidationError({ collection: 'articles', errors: problems, req })

  if (data.infobox !== undefined) out.infobox = checked.rows as Article['infobox']
  return out
}
