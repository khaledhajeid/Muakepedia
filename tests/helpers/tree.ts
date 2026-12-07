import type { Payload } from 'payload'

import { V01_CODES } from '@/tree/v01'

/*
 * Shared by the tree integration specs: unique node codes per run, and a cleanup that
 * removes a spec's proposals, nodes, links, releases and change log entries. Codes that stay in the
 * change log count as retired and could never be issued again. The suites share their
 * database with the seeded v0.1 tree, so they never issue its codes or touch its nodes.
 */

const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

export function codeMaker() {
  const issued = new Set<string>()
  let seq = Math.floor(Math.random() * 26 ** 3)
  const next = () => {
    let code: string
    do {
      seq = (seq + 7919) % 26 ** 3
      code = `MAK-${letters[Math.floor(seq / 676)]}${letters[Math.floor(seq / 26) % 26]}${letters[seq % 26]}`
    } while (issued.has(code) || V01_CODES.has(code))
    issued.add(code)
    return code
  }
  return { next, issued }
}

export async function cleanupTree(
  payload: Payload,
  { tag, codes, releases = [] }: { tag: string; codes: Set<string>; releases?: number[] },
) {
  // Proposals first: implementing one cites it in the change log and the nodes it made.
  await payload.delete({
    collection: 'node-proposals',
    where: { 'submitter.email': { like: `${tag}-` } },
    overrideAccess: true,
  })
  const { docs } = await payload.find({
    collection: 'classification-nodes',
    where: { nameEn: { like: tag } },
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  const ids = docs.map((d) => d.id)
  if (ids.length) {
    await payload.delete({
      collection: 'node-relations',
      where: { or: [{ from: { in: ids } }, { to: { in: ids } }] },
      overrideAccess: true,
    })
  }
  // Leaves first: a node with branches cannot be deleted.
  for (const d of docs.sort((a, b) => (b.path?.length ?? 0) - (a.path?.length ?? 0))) {
    await payload.delete({ collection: 'classification-nodes', id: d.id, overrideAccess: true })
  }
  if (codes.size) {
    await payload.delete({
      collection: 'node-changes',
      where: { nodeCode: { in: [...codes] } },
      overrideAccess: true,
    })
  }
  // Published releases refuse deletion by design; tests remove theirs below the hooks.
  if (releases.length) {
    await payload.db.deleteMany({ collection: 'tree-releases', where: { id: { in: releases } } })
  }
  await payload.delete({
    collection: 'users',
    where: { email: { like: `${tag}-` } },
    overrideAccess: true,
  })
}

/**
 * The release specs open and publish their own drafts, and only one draft may be open.
 * This sets the database's open release (v0.1 once seeded) aside, below the hooks, and
 * returns what puts it back. Restore in `afterAll`, after cleanup removed the spec's own.
 */
export async function parkOpenRelease(payload: Payload): Promise<() => Promise<void>> {
  const { docs } = await payload.find({
    collection: 'tree-releases',
    where: { status: { equals: 'draft' } },
    depth: 0,
    overrideAccess: true,
  })
  const ids = docs.map((r) => r.id)
  const set = (status: 'draft' | 'published') =>
    Promise.all(
      ids.map((id) => payload.db.updateOne({ collection: 'tree-releases', id, data: { status } })),
    )
  await set('published')
  return async () => {
    await set('draft')
  }
}
