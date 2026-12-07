import type { PayloadRequest } from 'payload'
import { ValidationError } from 'payload'

import { relationId } from '@/access/roles'
import { ar } from '@/i18n/ar'
import type { ClassificationNode, NodeProposal } from '@/payload-types'

import type { Level, LinkType, RelationType } from './rules'

const t = ar.proposals

type Row = Record<string, unknown>
/** Array rows without the ids they had on the proposal. */
const rows = <K extends string>(value: unknown, key: K) =>
  (Array.isArray(value) ? (value as Row[]) : [])
    .filter((r) => typeof r?.[key] === 'string' && (r[key] as string).trim() !== '')
    .map((r) => ({ [key]: (r[key] as string).trim() }) as Record<K, string>)

async function openReleaseVersion(req: PayloadRequest): Promise<string | undefined> {
  const { docs } = await req.payload.find({
    collection: 'tree-releases',
    where: { status: { equals: 'draft' } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })
  return docs[0]?.version ?? undefined
}

/**
 * Step 5 (Table 18): carries out an approved proposal in the tree, with the caller's own
 * access, so the tree's rules and permissions apply exactly as if they had made the change
 * by hand. Every change is saved citing the proposal, so the change log records it.
 *
 * - A new node is created from the form (card, place, sources, justification), approved
 *   and listed, in the open release; then its knowledge links (field 9).
 * - New knowledge links are created from the node the proposal is about.
 * - Any other change (an edit, a move, a merge, an archive) is made by hand in the tree,
 *   choosing the proposal in the form; here it is only checked that the change log holds
 *   at least one entry citing it. A change outside the tree ("other") needs none.
 *
 * Returns the node the proposal produced or concerned, for the record.
 */
export async function implementProposal(
  req: PayloadRequest,
  proposal: NodeProposal,
): Promise<number | null> {
  const reason = `${t.implementReason(proposal.id)}${proposal.rationale ? ` — ${proposal.rationale}` : ''}`
  const cite = { changeReason: reason, changeProposal: proposal.id }
  const target = relationId(proposal.target ?? null)

  /** Field 9's links from `from`, one at a time: each one's duplicate check reads the others. */
  const link = async (from: number) => {
    for (const r of proposal.relations ?? []) {
      await req.payload.create({
        collection: 'node-relations',
        data: {
          from,
          to: relationId(r.node)!,
          type: r.type as LinkType,
          note: r.note || null,
          date: new Date().toISOString(),
          ...cite,
        },
        depth: 0,
        overrideAccess: false,
        req,
      })
    }
  }

  if (proposal.kind === 'create') {
    const treeVersion = await openReleaseVersion(req)
    const node = await req.payload.create({
      collection: 'classification-nodes',
      data: {
        code: proposal.proposedCode!,
        nameAr: proposal.nameAr!,
        nameEn: proposal.nameEn!,
        synonymsAr: rows(proposal.synonymsAr, 'name'),
        level: proposal.level as Level,
        parent: relationId(proposal.parent ?? null),
        parentRelationType: (proposal.parentRelationType as RelationType) ?? null,
        definition: proposal.definition,
        scope: proposal.scope,
        includes: rows(proposal.includes, 'item'),
        excludes: rows(proposal.excludes, 'item'),
        justification: proposal.justification,
        sources: rows(proposal.sources, 'citation'),
        status: 'approved',
        activation: 'listed',
        ...(treeVersion && { treeVersion }),
        ...cite,
      } as ClassificationNode & typeof cite,
      depth: 0,
      overrideAccess: false,
      req,
    })
    await link(node.id)
    return node.id
  }

  if (proposal.kind === 'link') {
    await link(target!)
    return target
  }

  const { docs } = await req.payload.find({
    collection: 'node-changes',
    where: { proposal: { equals: proposal.id } },
    sort: 'createdAt',
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })
  if (!docs.length && proposal.kind !== 'other') {
    throw new ValidationError({
      collection: 'node-proposals',
      errors: [{ path: 'status', message: t.errors.notImplemented }],
      req,
    })
  }
  return relationId(docs[0]?.node ?? null) ?? target
}
