import {
  commitTransaction,
  createLocalReq,
  initTransaction,
  killTransaction,
  type Payload,
  type RequiredDataFromCollectionSlug,
} from 'payload'

import {
  V01_CODES,
  V01_LINKS,
  V01_NODES,
  V01_REASON,
  V01_RELEASE_SUMMARY,
  V01_VERSION,
} from './v01'

export type SeedTreeResult =
  | { seeded: true; nodes: number; links: number; release: string | null }
  | { seeded: false; reason: 'present' }

/**
 * Seeds tree v0.1 into a database that has never held it: the nodes and links are created
 * through the collections (so every tree rule and the change log apply), in one
 * transaction, with release 0.1 opened first when the database has no release yet.
 *
 * Once any v0.1 code exists, or ever existed (the change log remembers deleted codes), it
 * does nothing: the tree then belongs to its editors, and re-seeding would undo their work.
 * Safe to run on every deploy.
 */
export async function seedTreeV01(payload: Payload): Promise<SeedTreeResult> {
  const codes = [...V01_CODES]
  const [nodes, history] = await Promise.all([
    payload.count({
      collection: 'classification-nodes',
      where: { code: { in: codes } },
      overrideAccess: true,
    }),
    payload.count({
      collection: 'node-changes',
      where: { nodeCode: { in: codes } },
      overrideAccess: true,
    }),
  ])
  if (nodes.totalDocs || history.totalDocs) return { seeded: false, reason: 'present' }

  const req = await createLocalReq({}, payload)
  const ownTransaction = await initTransaction(req)
  try {
    // Changes attach to the open release; v0.1 opens it on a database without releases.
    let release: string | null = null
    const releases = await payload.find({
      collection: 'tree-releases',
      limit: 1,
      depth: 0,
      overrideAccess: true,
      req,
    })
    if (releases.totalDocs === 0) {
      const created = await payload.create({
        collection: 'tree-releases',
        data: {
          version: V01_VERSION,
          summary: V01_RELEASE_SUMMARY,
        } as RequiredDataFromCollectionSlug<'tree-releases'>,
        overrideAccess: true,
        req,
      })
      release = created.version
    }

    const ids = new Map<string, number>()
    // Parents before children: the list runs domain by domain, and levels only go down.
    const ordered = [...V01_NODES].sort((a, b) => a.level.localeCompare(b.level))
    for (const node of ordered) {
      const parent = node.parent ? ids.get(node.parent) : undefined
      if (node.parent && parent === undefined) throw new Error(`Unknown parent ${node.parent}`)
      const doc = await payload.create({
        collection: 'classification-nodes',
        data: {
          code: node.code,
          nameAr: node.nameAr,
          nameEn: node.nameEn,
          level: node.level,
          parent: parent ?? null,
          parentRelationType: node.parentRelationType ?? null,
          status: 'proposed',
          activation: node.activation,
          treeVersion: V01_VERSION,
          synonymsAr: (node.synonymsAr ?? []).map((name) => ({ name })),
          definition: node.definition ?? null,
          definitionSource: node.definitionSource ?? null,
          scope: node.scope ?? null,
          includes: (node.includes ?? []).map((item) => ({ item })),
          excludes: (node.excludes ?? []).map((item) => ({ item })),
          justification: node.justification ?? null,
          changeReason: V01_REASON,
        },
        overrideAccess: true,
        req,
      })
      ids.set(node.code, doc.id)
    }

    for (const link of V01_LINKS) {
      await payload.create({
        collection: 'node-relations',
        data: {
          from: ids.get(link.from)!,
          to: ids.get(link.to)!,
          type: link.type,
          note: link.note,
          changeReason: V01_REASON,
        } as RequiredDataFromCollectionSlug<'node-relations'>,
        overrideAccess: true,
        req,
      })
    }

    if (ownTransaction) await commitTransaction(req)
    return { seeded: true, nodes: ids.size, links: V01_LINKS.length, release }
  } catch (err) {
    if (ownTransaction) await killTransaction(req)
    throw err
  }
}
