import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { OTHER } from '@/lib/alphabet'
import { loadAzIndex, loadIndexLetters } from '@/lib/azIndex'
import { loadHome } from '@/lib/home'
import { publicPaths } from '@/lib/publicPaths'
import config from '@/payload.config'
import type { Article, ClassificationNode, User } from '@/payload-types'

import { publishable, type Publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * The A–Z index (P3-14): public articles filed by letter with «ال» set aside, each with its
 * domain and address; drafts and archived articles left out; the home's teaser counts.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `az-${Date.now()}`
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

const article = (titleAr: string, data: Partial<Article> = {}, status = 'published') =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `${titleAr} ${tag}`,
      primaryNode: field.id,
      ...ready,
      _status: status,
      ...data,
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

describe('A–Z index', () => {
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

  it('files public articles by letter, with their domain and address', async () => {
    const cell = await article('الخلية', { titleEn: 'Cell' })
    const algo = await article('خوارزمية')
    const protein = await article('بروتين')
    const dna = await article('DNA')
    const draft = await article('ثدييات', {}, 'draft')
    const archived = await article('ثعالب')
    await payload.update({
      collection: 'articles',
      id: archived.id,
      data: { archived: true },
      ...as(editor),
    })

    const { groups, total } = await loadAzIndex(payload)
    const ours = (letter: string) =>
      (groups.find((g) => g.letter === letter)?.entries ?? []).filter((e) => e.title.endsWith(tag))

    // «الخلية» under خ, before «خوارزمية» (the article set aside: خلية < خوارزمية).
    expect(ours('خ').map((e) => e.id)).toEqual([cell.id, algo.id])
    expect(ours('ب').map((e) => e.id)).toEqual([protein.id])
    expect(ours(OTHER).map((e) => e.id)).toEqual([dna.id])
    expect(ours('ث')).toEqual([])
    const all = groups.flatMap((g) => g.entries.map((e) => e.id))
    expect(all).not.toContain(draft.id)
    expect(all).not.toContain(archived.id)
    expect(total).toBe(all.length)

    const entry = ours('خ')[0]
    expect(entry).toMatchObject({
      code: cell.code,
      titleEn: 'Cell',
      domain: `مجال ${tag}`,
      href: publicPaths.article(cell.slug as string),
    })

    // The other group comes last.
    expect(groups.at(-1)?.letter).toBe(OTHER)

    const letters = await loadIndexLetters(payload)
    const counts = new Map(letters.map((l) => [l.letter, l.count]))
    for (const g of groups) expect(counts.get(g.letter)).toBe(g.entries.length)

    // The home's teaser, on by default.
    const home = await loadHome(payload)
    expect(home.index.find((l) => l.letter === 'خ')?.count).toBe(counts.get('خ'))
  })
})
