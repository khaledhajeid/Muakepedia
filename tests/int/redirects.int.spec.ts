import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { relationId } from '@/access/roles'
import { publicPaths } from '@/lib/publicPaths'
import {
  resolveArticleCode,
  resolveArticleSlug,
  resolveNodeCode,
  resolvePath,
} from '@/lib/redirects'
import config from '@/payload.config'
import type { Article, ClassificationNode, Redirect, User } from '@/payload-types'

import { cleanupTree, codeMaker } from '../helpers/tree'
import { publishable, type Publishable, SIGNED_CHECKLIST } from '../helpers/checklist'

/*
 * Redirects (P1-14): old article slugs, merged and archived articles, merged nodes and
 * hand-made redirects, resolved the way public pages will, against the real database.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `redirects-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let superAdmin: User
let editor: User
let domain: ClassificationNode
let field: ClassificationNode

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({ data: { errors: [expect.objectContaining({ path })] } })

let nameSeq = 0
const node = (data: Partial<ClassificationNode>) =>
  payload.create({
    collection: 'classification-nodes',
    data: {
      code: nextCode(),
      nameAr: `مدخل ${tag} ${++nameSeq}`,
      nameEn: `Node ${tag} ${nameSeq}`,
      status: 'approved',
      ...(data.level !== 'L1' && { parentRelationType: 'genusSpecies' as const }),
      ...data,
    } as RequiredDataFromCollectionSlug<'classification-nodes'>,
    overrideAccess: true,
  })

let titleSeq = 0
const article = (data: Partial<Article> = {}) =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `مقالة ${tag} ${++titleSeq}`,
      primaryNode: field.id,
      ...ready,
      _status: 'published',
      ...data,
    } as Article,
    ...as(editor),
  })

const edit = (id: number, data: Partial<Article>, draft = false) =>
  payload.update({
    collection: 'articles',
    id,
    // A live save is a new version: the editor signs the checklist for it.
    data: draft ? data : { checklist: SIGNED_CHECKLIST, ...data },
    draft,
    ...as(editor),
  })

const redirectsFrom = async (from: string) =>
  (
    await payload.find({
      collection: 'redirects',
      where: { from: { equals: from } },
      depth: 0,
      overrideAccess: true,
    })
  ).docs as Redirect[]

describe('Redirects', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    domain = await node({ level: 'L1' })
    field = await node({ level: 'L2', parent: domain.id })
    const seed = (n: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: { email: `${tag}-${n}@example.test`, password: PASSWORD, ...data } as User,
        overrideAccess: true,
      })
    superAdmin = await seed('admin', { role: 'superAdmin' })
    editor = await seed('editor', { role: 'editor', scopeNodes: [domain.id] })
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'redirects',
      where: { or: [{ from: { like: tag } }, { toPath: { like: tag } }] },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
    await cleanupTree(payload, { tag, codes: issued })
  })

  describe('article slugs', () => {
    it('renders the current slug and redirects old ones, without chains', async () => {
      const a = await article({ slug: `أول-${tag}` })
      expect(await resolveArticleSlug(payload, a.slug!)).toEqual({ kind: 'article', id: a.id })

      await edit(a.id, { slug: `ثان-${tag}` })
      const first = await redirectsFrom(publicPaths.article(`أول-${tag}`))
      expect(first).toHaveLength(1)
      expect(first[0]).toMatchObject({ reason: 'slugChange', targetType: 'article' })
      expect(relationId(first[0].toArticle as number)).toBe(a.id)

      await edit(a.id, { slug: `ثالث-${tag}` })
      const current = { kind: 'redirect', to: publicPaths.article(`ثالث-${tag}`) }
      // Percent-encoded, as browsers send it.
      expect(await resolveArticleSlug(payload, encodeURIComponent(`أول-${tag}`))).toEqual(current)
      expect(await resolveArticleSlug(payload, `ثان-${tag}`)).toEqual(current)
      expect(await resolveArticleCode(payload, a.code!.toLowerCase())).toEqual(current)
    })

    it('leaves the live address alone while a draft changes the slug', async () => {
      const a = await article({ slug: `حي-${tag}` })
      await edit(a.id, { slug: `مسودة-${tag}`, _status: 'draft' }, true)
      expect(await redirectsFrom(publicPaths.article(`حي-${tag}`))).toHaveLength(0)
      expect(await resolveArticleSlug(payload, `حي-${tag}`)).toEqual({ kind: 'article', id: a.id })
      expect(await resolveArticleSlug(payload, `مسودة-${tag}`)).toEqual({ kind: 'notFound' })

      await edit(a.id, { _status: 'published' })
      expect(await resolveArticleSlug(payload, `حي-${tag}`)).toEqual({
        kind: 'redirect',
        to: publicPaths.article(`مسودة-${tag}`),
      })
    })

    it('never redirects a slug that was never public', async () => {
      const a = await payload.create({
        collection: 'articles',
        data: {
          titleAr: `مسودة ${tag} ${++titleSeq}`,
          primaryNode: field.id,
          ...ready,
          slug: `خاص-${tag}`,
        },
        draft: true,
        ...as(editor),
      })
      await edit(a.id, { slug: `خاص-جديد-${tag}` }, true)
      expect(await redirectsFrom(publicPaths.article(`خاص-${tag}`))).toHaveLength(0)
      expect(await resolveArticleCode(payload, a.code!)).toEqual({ kind: 'notFound' })
    })

    it('lets an article take back an old slug, its own or another one', async () => {
      const a = await article({ slug: `قديم-${tag}` })
      await edit(a.id, { slug: `جديد-${tag}` })
      await edit(a.id, { slug: `قديم-${tag}` })
      expect(await redirectsFrom(publicPaths.article(`قديم-${tag}`))).toHaveLength(0)
      expect(await redirectsFrom(publicPaths.article(`جديد-${tag}`))).toHaveLength(1)

      const b = await article({ slug: `جديد-${tag}` })
      expect(await redirectsFrom(publicPaths.article(`جديد-${tag}`))).toHaveLength(0)
      expect(await resolveArticleSlug(payload, `جديد-${tag}`)).toEqual({
        kind: 'article',
        id: b.id,
      })
    })
  })

  describe('archive and merge', () => {
    it('turns an archived article into a tombstone, and a merged one into a redirect', async () => {
      const target = await article()
      const old = await article({ slug: `مدموج-${tag}` })
      await edit(old.id, { slug: `مدموج-ثان-${tag}` })

      await edit(old.id, { archived: true })
      expect(await resolveArticleSlug(payload, old.slug!)).toEqual({ kind: 'gone' })
      expect(await resolveArticleCode(payload, old.code!)).toEqual({ kind: 'gone' })

      await edit(old.id, { mergedInto: target.id })
      const there = { kind: 'redirect', to: publicPaths.article(target.slug!) }
      expect(await resolveArticleSlug(payload, `مدموج-${tag}`)).toEqual(there)
      expect(await resolveArticleSlug(payload, `مدموج-ثان-${tag}`)).toEqual(there)
      expect(await resolveArticleCode(payload, old.code!)).toEqual(there)

      // Merges chain: the target merged onward leads to the last live article.
      const last = await article()
      await edit(target.id, { archived: true, mergedInto: last.id })
      expect(await resolveArticleCode(payload, old.code!)).toEqual({
        kind: 'redirect',
        to: publicPaths.article(last.slug!),
      })

      // Unarchiving drops the merge.
      const back = await edit(old.id, { archived: false })
      expect(back.mergedInto ?? null).toBeNull()
      expect(await resolveArticleCode(payload, old.code!)).toEqual({
        kind: 'redirect',
        to: publicPaths.article(back.slug!),
      })
    })

    it('merges only into a live article other than itself', async () => {
      const a = await article()
      const archived = await article({ archived: true })
      const draft = await payload.create({
        collection: 'articles',
        data: {
          titleAr: `مسودة ${tag} ${++titleSeq}`,
          primaryNode: field.id,
          ...ready,
        },
        draft: true,
        ...as(editor),
      })
      for (const target of [a.id, archived.id, draft.id]) {
        await rejectsOn(edit(a.id, { archived: true, mergedInto: target }), 'mergedInto')
      }
      // Without archiving, a merge target is ignored.
      const kept = await edit(a.id, { mergedInto: archived.id })
      expect(kept.mergedInto ?? null).toBeNull()
    })

    it('redirects a merged node code and keeps an archived one', async () => {
      const keep = await node({ level: 'L2', parent: domain.id })
      const merged = await node({ level: 'L2', parent: domain.id })
      const archivedOnly = await node({ level: 'L2', parent: domain.id })

      expect(await resolveNodeCode(payload, merged.code)).toEqual({ kind: 'node', id: merged.id })
      const update = (id: number, data: Partial<ClassificationNode>) =>
        payload.update({
          collection: 'classification-nodes',
          id,
          data,
          ...as(superAdmin),
        })
      await rejectsOn(
        update(merged.id, { status: 'archived', mergedInto: merged.id }),
        'mergedInto',
      )
      await update(archivedOnly.id, { status: 'archived' })
      await rejectsOn(
        update(merged.id, { status: 'archived', mergedInto: archivedOnly.id }),
        'mergedInto',
      )

      await update(merged.id, { status: 'archived', mergedInto: keep.id })
      expect(await resolveNodeCode(payload, merged.code.toLowerCase())).toEqual({
        kind: 'redirect',
        to: publicPaths.node(keep.code),
      })
      expect(await resolveNodeCode(payload, archivedOnly.code)).toEqual({
        kind: 'node',
        id: archivedOnly.id,
      })

      const { docs } = await payload.find({
        collection: 'node-changes',
        where: { nodeCode: { equals: merged.code } },
        sort: '-createdAt',
        limit: 1,
        overrideAccess: true,
      })
      expect(docs[0].type).toBe('merged')
    })

    it('still edits and merges a node archived with its whole branch', async () => {
      const update = (id: number, data: Partial<ClassificationNode>) =>
        payload.update({ collection: 'classification-nodes', id, data, ...as(superAdmin) })
      const keep = await node({ level: 'L2', parent: domain.id })
      const branch = await node({ level: 'L2', parent: domain.id })
      const leaf = await node({ level: 'L3', parent: branch.id })
      await update(leaf.id, { status: 'archived' })
      await update(branch.id, { status: 'archived' })

      await update(leaf.id, { definition: `تصحيح ${tag}` })
      const science = await node({ level: 'L3', parent: keep.id })
      const merged = await update(leaf.id, { mergedInto: science.id })
      expect(relationId(merged.mergedInto as number)).toBe(science.id)
      // Reviving it, or placing a new node, under the archived branch is still refused.
      await rejectsOn(update(leaf.id, { status: 'proposed' }), 'parent')
      await rejectsOn(node({ level: 'L3', parent: branch.id }), 'parent')
    })

    it('keeps node merges to the Super Admin', async () => {
      // A knowledge engineer edits L4/L5 nodes, but merging is a major change.
      const science = await node({ level: 'L3', parent: field.id })
      const keep = await node({ level: 'L4', parent: science.id })
      const merged = await node({ level: 'L4', parent: science.id, status: 'archived' })
      const engineer = await payload.create({
        collection: 'users',
        data: {
          email: `${tag}-engineer@example.test`,
          password: PASSWORD,
          role: 'editor',
          capabilities: ['knowledgeEngineer'],
        } as User,
        overrideAccess: true,
      })
      const after = await payload.update({
        collection: 'classification-nodes',
        id: merged.id,
        data: { mergedInto: keep.id, definition: `تعريف ${tag}` },
        ...as(engineer),
      })
      expect(after.definition).toBe(`تعريف ${tag}`)
      expect(after.mergedInto ?? null).toBeNull()
    })
  })

  describe('hand-made redirects', () => {
    const from = `/قديم/${tag}`

    it('are the Super Admin’s, and lead to articles, nodes or site paths', async () => {
      const a = await article()
      await expect(
        payload.create({
          collection: 'redirects',
          data: { from, targetType: 'article', toArticle: a.id },
          ...as(editor),
        }),
      ).rejects.toThrow()

      const row = await payload.create({
        collection: 'redirects',
        data: {
          from: encodeURI(`${from}/`),
          targetType: 'article',
          toArticle: a.id,
          reason: 'slugChange',
        },
        ...as(superAdmin),
      })
      expect(row).toMatchObject({ from, reason: 'manual' })
      expect(await resolvePath(payload, encodeURI(from))).toEqual({
        kind: 'redirect',
        to: publicPaths.article(a.slug!),
      })

      await payload.update({
        collection: 'redirects',
        id: row.id,
        data: { targetType: 'node', toNode: field.id },
        ...as(superAdmin),
      })
      expect(await resolvePath(payload, from)).toEqual({
        kind: 'redirect',
        to: publicPaths.node(field.code),
      })

      // Path targets chain through other rows; loops end as not found.
      const second = `/وسيط/${tag}`
      await payload.update({
        collection: 'redirects',
        id: row.id,
        data: { targetType: 'path', toPath: second },
        ...as(superAdmin),
      })
      expect(await resolvePath(payload, from)).toEqual({ kind: 'redirect', to: second })
      const loop = await payload.create({
        collection: 'redirects',
        data: { from: second, targetType: 'path', toPath: from },
        ...as(superAdmin),
      })
      expect(await resolvePath(payload, from)).toEqual({ kind: 'notFound' })
      await payload.delete({ collection: 'redirects', id: loop.id, overrideAccess: true })

      // Staff read the list; visitors never do.
      await expect(
        payload.find({ collection: 'redirects', overrideAccess: false }),
      ).rejects.toThrow()
      expect(
        (await payload.find({ collection: 'redirects', ...as(editor) })).totalDocs,
      ).toBeGreaterThan(0)
    })

    it('refuse off-site targets, system paths and live article addresses', async () => {
      const a = await article()
      const make = (data: Partial<Redirect>) =>
        payload.create({ collection: 'redirects', data: data as Redirect, ...as(superAdmin) })
      for (const toPath of ['https://evil.example', '//evil.example', '/\\evil.example']) {
        await rejectsOn(make({ from: `/x/${tag}`, targetType: 'path', toPath }), 'toPath')
      }
      await rejectsOn(
        make({ from: `/x/${tag}`, targetType: 'path', toPath: `/x/${tag}` }),
        'toPath',
      )
      await rejectsOn(make({ from: '/admin', targetType: 'path', toPath: '/' }), 'from')
      await rejectsOn(make({ from: '/', targetType: 'path', toPath: '/x' }), 'from')
      await rejectsOn(
        make({ from: publicPaths.article(a.slug!), targetType: 'path', toPath: '/' }),
        'from',
      )
      await rejectsOn(make({ from: `/y/${tag}`, targetType: 'article' }), 'toArticle')
    })
  })
})
