import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { relationId } from '@/access/roles'
import config from '@/payload.config'
import type { Article, ClassificationNode, InfoboxTemplate, User } from '@/payload-types'

import { cleanupTree, codeMaker } from '../helpers/tree'
import { publishable, type Publishable } from '../helpers/checklist'

/*
 * Infobox templates (P2-08): configured by the Super Admin, inherited down the tree, and
 * enforced on every article's infobox rows, against the real database.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `infobox-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let superAdmin: User
let editor: User
let domain: ClassificationNode
let field: ClassificationNode
let branch: ClassificationNode
let concept: InfoboxTemplate
let organism: InfoboxTemplate

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })

const rejectsOn = (promise: Promise<unknown>, path: string) =>
  expect(promise).rejects.toMatchObject({ data: { errors: [expect.objectContaining({ path })] } })

let seq = 0
const node = (data: Partial<ClassificationNode>) =>
  payload.create({
    collection: 'classification-nodes',
    data: {
      code: nextCode(),
      nameAr: `مدخل ${tag} ${++seq}`,
      nameEn: `Node ${tag} ${seq}`,
      status: 'approved',
      ...(data.level !== 'L1' && { parentRelationType: 'genusSpecies' as const }),
      ...data,
    } as RequiredDataFromCollectionSlug<'classification-nodes'>,
    overrideAccess: true,
  })

const template = (name: string, fields: InfoboxTemplate['fields']) =>
  payload.create({
    collection: 'infobox-templates',
    data: { name: `${name} ${tag}`, fields },
    ...as(superAdmin),
  })

const article = (data: Partial<Article> = {}, draft = false) =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `مقالة ${tag} ${++seq}`,
      primaryNode: field.id,
      ...ready,
      _status: draft ? 'draft' : 'published',
      ...data,
    } as Article,
    draft,
    ...as(editor),
  })

describe('Infobox templates', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    const seed = (n: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: { email: `${tag}-${n}@example.test`, password: PASSWORD, role: 'reviewer', ...data },
        overrideAccess: true,
      })
    superAdmin = await seed('admin', { role: 'superAdmin' })
    domain = await node({ level: 'L1' })
    field = await node({ level: 'L2', parent: domain.id })
    branch = await node({ level: 'L3', parent: field.id })
    editor = await seed('editor', { role: 'editor', scopeNodes: [domain.id] })

    concept = await template('مفهوم', [
      { key: 'field', label: 'المجال العلمي', kind: 'node', required: true },
      { key: 'mesh', label: 'معرّف MeSH', kind: 'authority', authority: 'mesh' },
      { key: 'coinedIn', label: 'سنة ظهوره', kind: 'year' },
      { key: 'applications', label: 'التطبيقات', kind: 'list' },
    ])
    organism = await template('كائن حي', [
      { key: 'scientificName', label: 'الاسم العلمي', kind: 'text', required: true },
      { key: 'formula', label: 'صيغة', kind: 'formula' },
    ])
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      overrideAccess: true,
    })
    await cleanupTree(payload, { tag, codes: issued })
    await payload.delete({
      collection: 'infobox-templates',
      where: { name: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
  })

  describe('templates', () => {
    it('only the Super Admin changes them; staff read them, the public does not', async () => {
      const data = {
        name: `قالب ${tag}`,
        fields: [{ key: 'x', label: 'س', kind: 'text' as const }],
      }
      await expect(
        payload.create({ collection: 'infobox-templates', data, ...as(editor) }),
      ).rejects.toThrow()
      await expect(
        payload.update({
          collection: 'infobox-templates',
          id: concept.id,
          data: { name: `مغيَّر ${tag}` },
          ...as(editor),
        }),
      ).rejects.toThrow()
      await expect(
        payload.delete({ collection: 'infobox-templates', id: organism.id, ...as(editor) }),
      ).rejects.toThrow()
      const read = await payload.findByID({
        collection: 'infobox-templates',
        id: concept.id,
        ...as(editor),
      })
      expect(read.fields.map((f) => f.key)).toEqual(['field', 'mesh', 'coinedIn', 'applications'])
      await expect(
        payload.findByID({
          collection: 'infobox-templates',
          id: concept.id,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
    })

    it('want well-formed keys, each once, and an authority on identifier rows', async () => {
      await rejectsOn(
        template('مفاتيح', [{ key: 'Bad key', label: 'س', kind: 'text' }]),
        'fields.0.key',
      )
      await rejectsOn(
        template('مكرر', [
          { key: 'name', label: 'س', kind: 'text' },
          { key: 'name', label: 'ص', kind: 'text' },
        ]),
        'fields.1.key',
      )
      await rejectsOn(
        template('ملف', [{ key: 'mesh', label: 'س', kind: 'authority' }]),
        'fields.0.authority',
      )
      // An authority on a row of another kind is dropped.
      const plain = await template('نص', [
        { key: 'name', label: 'س', kind: 'text', authority: 'mesh' },
      ])
      expect(plain.fields[0].authority ?? null).toBeNull()
    })
  })

  describe('articles', () => {
    it("take the template of their node's nearest ancestor that has one", async () => {
      await payload.update({
        collection: 'classification-nodes',
        id: domain.id,
        data: { infoboxTemplate: concept.id },
        overrideAccess: true,
      })
      const inherited = await article({ primaryNode: branch.id }, true)
      expect(relationId(inherited.infoboxTemplate)).toBe(concept.id)

      await payload.update({
        collection: 'classification-nodes',
        id: branch.id,
        data: { infoboxTemplate: organism.id },
        overrideAccess: true,
      })
      const own = await article({ primaryNode: branch.id }, true)
      expect(relationId(own.infoboxTemplate)).toBe(organism.id)

      // A template the editor chose stays.
      const chosen = await article({ primaryNode: branch.id, infoboxTemplate: concept.id }, true)
      expect(relationId(chosen.infoboxTemplate)).toBe(concept.id)
    })

    it('store rows normalized to their kind', async () => {
      const doc = await article({
        infoboxTemplate: concept.id,
        infobox: [
          { key: 'field', value: field.code.toLowerCase() },
          { key: 'mesh', value: ' d009369 ' },
          { key: 'coinedIn', value: '٥٠٠ ق.م' },
          { key: 'applications', value: '- الطب\n\n- الزراعة' },
        ],
      })
      expect(doc.infobox?.map((r) => r.value)).toEqual([
        field.code,
        'D009369',
        '-500',
        'الطب\nالزراعة',
      ])
    })

    it('refuse rows the template lacks, repeats and values of the wrong kind', async () => {
      const draft = (infobox: Article['infobox']) =>
        article({ infoboxTemplate: concept.id, infobox }, true)
      await rejectsOn(draft([{ key: 'colour', value: 'أحمر' }]), 'infobox.0.key')
      await rejectsOn(
        draft([
          { key: 'mesh', value: 'D009369' },
          { key: 'mesh', value: 'D009370' },
        ]),
        'infobox.1.key',
      )
      await rejectsOn(draft([{ key: 'mesh', value: 'Q42' }]), 'infobox.0.value')
      await rejectsOn(draft([{ key: 'coinedIn', value: '3000' }]), 'infobox.0.value')
      await rejectsOn(
        article(
          { infoboxTemplate: organism.id, infobox: [{ key: 'formula', value: '\\frac{' }] },
          true,
        ),
        'infobox.0.value',
      )
    })

    it('link node rows only to approved nodes in the tree', async () => {
      const proposed = await node({ level: 'L3', parent: field.id, status: 'proposed' })
      const draft = (value: string) =>
        article({ infoboxTemplate: concept.id, infobox: [{ key: 'field', value }] }, true)
      await rejectsOn(draft('MAK-ZZQ'), 'infobox.0.value')
      await rejectsOn(draft(proposed.code), 'infobox.0.value')
      await expect(draft(field.code)).resolves.toBeTruthy()
    })

    it('publish only with the required rows filled; drafts may wait', async () => {
      const draft = await article(
        { infoboxTemplate: concept.id, infobox: [{ key: 'mesh', value: 'D009369' }] },
        true,
      )
      await rejectsOn(
        payload.update({
          collection: 'articles',
          id: draft.id,
          data: { _status: 'published' },
          ...as(editor),
        }),
        'infobox',
      )
      const published = await payload.update({
        collection: 'articles',
        id: draft.id,
        data: {
          _status: 'published',
          infobox: [
            { key: 'mesh', value: 'D009369' },
            { key: 'field', value: field.code },
          ],
        },
        ...as(editor),
      })
      expect(published._status).toBe('published')
    })

    it('refuse rows when no template applies', async () => {
      const bare = await node({ level: 'L1' })
      await rejectsOn(
        payload.create({
          collection: 'articles',
          data: {
            titleAr: `بلا قالب ${tag}`,
            primaryNode: bare.id,
            ...ready,
            infobox: [{ key: 'x', value: 'س' }],
          } as Article,
          draft: true,
          overrideAccess: true,
        }),
        'infoboxTemplate',
      )
    })
  })

  it('keeps a template that a node or an article uses', async () => {
    await expect(
      payload.delete({ collection: 'infobox-templates', id: concept.id, ...as(superAdmin) }),
    ).rejects.toThrow()
    const unused = await template('غير مستعمل', [{ key: 'x', label: 'س', kind: 'text' }])
    await payload.delete({ collection: 'infobox-templates', id: unused.id, ...as(superAdmin) })
  })
})
