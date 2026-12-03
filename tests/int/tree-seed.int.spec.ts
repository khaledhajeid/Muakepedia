import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'
import type { ClassificationNode } from '@/payload-types'
import { seedTreeV01 } from '@/tree/seedV01'
import { V01_CODES, V01_LINKS, V01_NODES } from '@/tree/v01'

/*
 * Tree v0.1 seed (P1-08). The seed is permanent reference data (CI and Vercel run it after
 * the migrations), so this spec seeds a database that lacks the tree and leaves it there.
 */

let payload: Payload
let nodes: Map<string, ClassificationNode>

describe('tree v0.1 seed', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await seedTreeV01(payload)
    const { docs } = await payload.find({
      collection: 'classification-nodes',
      where: { code: { in: [...V01_CODES] } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
    nodes = new Map(docs.map((d) => [d.code, d]))
  })

  it('creates every v0.1 node under its parent, with its derived path and label', () => {
    expect(nodes.size).toBe(V01_NODES.length)
    for (const seed of V01_NODES) {
      const node = nodes.get(seed.code)!
      expect(node, seed.code).toMatchObject({ level: seed.level, nameAr: seed.nameAr })
      const parent = seed.parent ? nodes.get(seed.parent)! : null
      expect(node.parent ?? null).toBe(parent?.id ?? null)
      expect(node.path).toBe(`${parent?.path ?? '/'}${node.id}/`)
      expect(node.label).toBe(`${seed.code} — ${seed.nameAr}`)
    }
  })

  it('creates the Table 13 links between them', async () => {
    const { docs } = await payload.find({
      collection: 'node-relations',
      where: { from: { in: [...nodes.values()].map((n) => n.id) } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
    const code = new Map([...nodes.values()].map((n) => [n.id, n.code]))
    const links = docs.map(
      (l) => `${code.get(l.from as number)}→${code.get(l.to as number)}:${l.type}`,
    )
    for (const l of V01_LINKS) expect(links).toContain(`${l.from}→${l.to}:${l.type}`)
  })

  it('records each creation in the change log under a release', async () => {
    const { docs } = await payload.find({
      collection: 'node-changes',
      where: { and: [{ nodeCode: { in: [...V01_CODES] } }, { type: { equals: 'created' } }] },
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
    expect(new Set(docs.map((c) => c.nodeCode))).toEqual(new Set(V01_CODES))
    for (const entry of docs) expect(entry.release, entry.nodeCode!).not.toBeNull()
  })

  it('does nothing once the tree is there', async () => {
    const before = await payload.count({ collection: 'node-changes', overrideAccess: true })
    expect(await seedTreeV01(payload)).toEqual({ seeded: false, reason: 'present' })
    const after = await payload.count({ collection: 'node-changes', overrideAccess: true })
    expect(after.totalDocs).toBe(before.totalDocs)
  })
})
