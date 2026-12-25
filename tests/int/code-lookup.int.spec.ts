import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { entryHrefForCode } from '@/lib/codeLookup'
import { publicPaths } from '@/lib/publicPaths'
import config from '@/payload.config'
import type { Article, ClassificationNode, User } from '@/payload-types'

import { publishable, type Publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * A code typed into search reaches its entry from the database, not the index (P3-21):
 * public articles and approved nodes by code in any case; drafts, unknown codes and plain
 * words are no jump.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `code-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let editor: User
let domain: ClassificationNode
let field: ClassificationNode

const as = (user: User) => ({
  user: { ...user, _strategy: 'totp' } as User,
  overrideAccess: false as const,
})

const article = (titleAr: string, status = 'published') =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `${titleAr} ${tag}`,
      primaryNode: field.id,
      ...ready,
      _status: status,
    } as Article,
    ...(status === 'draft' ? { draft: true } : {}),
    ...as(editor),
  })

const node = (data: Partial<ClassificationNode>) =>
  payload.create({
    collection: 'classification-nodes',
    data: {
      code: nextCode(),
      nameEn: `Node ${tag}`,
      status: 'approved',
      ...data,
    } as RequiredDataFromCollectionSlug<'classification-nodes'>,
    overrideAccess: true,
  })

describe('entryHrefForCode', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    domain = await node({ nameAr: `مجال ${tag}`, level: 'L1' })
    field = await node({
      nameAr: `حقل ${tag}`,
      level: 'L2',
      parent: domain.id,
      parentRelationType: 'genusSpecies',
    } as Partial<ClassificationNode>)
    editor = await payload.create({
      collection: 'users',
      data: {
        email: `${tag}-editor@example.test`,
        password: PASSWORD,
        role: 'editor',
        scopeNodes: [domain.id],
      },
      overrideAccess: true,
    })
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      overrideAccess: true,
    })
    await cleanupTree(payload, { tag, codes: issued })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
  })

  it('leads a public article code, in any case, to the article page', async () => {
    const a = await article('خلية')
    expect(await entryHrefForCode(payload, ` ${String(a.code).toLowerCase()} `)).toBe(
      publicPaths.article(a.slug as string),
    )
  })

  it('leads an approved node code to its page', async () => {
    expect(await entryHrefForCode(payload, field.code)).toBe(publicPaths.node(field.code))
  })

  it('is no jump for drafts, proposed nodes, unknown codes and words', async () => {
    const draft = await article('مسودة', 'draft')
    const proposed = await node({ nameAr: `مقترح ${tag}`, level: 'L1', status: 'proposed' })
    expect(await entryHrefForCode(payload, String(draft.code))).toBeNull()
    expect(await entryHrefForCode(payload, proposed.code)).toBeNull()
    expect(await entryHrefForCode(payload, 'MAA-999999')).toBeNull()
    expect(await entryHrefForCode(payload, 'خلية')).toBeNull()
  })
})
