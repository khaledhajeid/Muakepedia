import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { nextCode } from '@/lib/articleCode'
import { loadPoliciesHub, loadPolicyPage, POLICY_PATHS } from '@/lib/policyPages'
import config from '@/payload.config'

/*
 * The policy pages (P3-17): a foundational document reaches readers only once published,
 * never as a draft; its page carries the current version, its PDF and the earlier published
 * versions; the policies page lists the published documents and the selection summaries of
 * the dossiers readers can see. Against the real database.
 */

const tag = `policy-${Date.now()}`
const started = new Date().toISOString()
const SLUG = 'theoretical-framework' as const

let payload: Payload
let saved: Record<string, unknown>
const dossierIds: number[] = []
let documentId: number | null = null

const richText = (text: string) => ({
  root: {
    type: 'root',
    direction: 'rtl' as const,
    format: '' as const,
    indent: 0,
    version: 1,
    children: [
      {
        type: 'paragraph',
        direction: 'rtl' as const,
        format: '' as const,
        indent: 0,
        version: 1,
        children: [{ type: 'text', text, version: 1 }],
      },
    ],
  },
})

const publish = (data: Record<string, unknown>) =>
  payload.updateGlobal({
    slug: SLUG,
    data: { _status: 'published', ...data },
    overrideAccess: true,
  })

const dossier = async (status: string, selectionSummary: string | null) => {
  const created = await payload.db.create({
    collection: 'dossiers',
    data: {
      titleAr: `ملف ${tag} ${status}`,
      rationale: 'مبررات',
      scope: 'نطاق',
      status,
      code: await nextCode(payload, 'dossier'),
      selectionSummary,
      selectedAt: selectionSummary ? new Date().toISOString() : null,
    },
  })
  dossierIds.push(created.id as number)
  return created as { id: number; code: string }
}

describe('policy pages', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    const {
      id: _id,
      createdAt: _c,
      updatedAt: _u,
      globalType: _g,
      ...data
    } = (await payload.findGlobal({
      slug: SLUG,
      depth: 0,
      overrideAccess: true,
    })) as unknown as Record<string, unknown>
    saved = data
  })

  afterAll(async () => {
    await payload.updateGlobal({
      slug: SLUG,
      data: { ...saved, _status: (saved._status as 'draft' | 'published' | undefined) ?? 'draft' },
      overrideAccess: true,
    })
    await payload.db.deleteVersions({
      globalSlug: SLUG,
      where: { createdAt: { greater_than_equal: started } },
    })
    if (dossierIds.length)
      await payload.db.deleteMany({ collection: 'dossiers', where: { id: { in: dossierIds } } })
    if (documentId != null)
      await payload.delete({ collection: 'documents', id: documentId, overrideAccess: true })
  })

  it('is nothing before a publication', async () => {
    const unpublished = {
      findGlobal: async () => ({ _status: 'draft', versionLabel: '0.1' }),
    } as unknown as Payload
    expect(await loadPolicyPage(unpublished, SLUG)).toBeNull()
  })

  it('shows the published version with its earlier versions, never a draft', async () => {
    const first = `7.${Date.now() % 1000}`
    const second = `${first}.1`
    await publish({
      title: `الإطار ${tag}`,
      versionLabel: first,
      effectiveDate: '2026-12-01T00:00:00.000Z',
      changeSummary: `أول ${tag}`,
      body: richText(`نص أول ${tag}`),
    })
    await publish({
      versionLabel: second,
      effectiveDate: '2026-12-15T00:00:00.000Z',
      changeSummary: `ثانٍ ${tag}`,
      body: richText(`نص ثانٍ ${tag}`),
    })
    await payload.updateGlobal({
      slug: SLUG,
      data: { body: richText(`مسودة ${tag}`), versionLabel: `${second}.9` },
      draft: true,
      overrideAccess: true,
    })

    const page = await loadPolicyPage(payload, SLUG)
    expect(page?.title).toBe(`الإطار ${tag}`)
    expect(page?.version).toEqual({
      label: second,
      effectiveDate: '2026-12-15T00:00:00.000Z',
      changeSummary: `ثانٍ ${tag}`,
    })
    expect(JSON.stringify(page?.body)).toContain(`نص ثانٍ ${tag}`)
    expect(JSON.stringify(page)).not.toContain(`مسودة ${tag}`)
    expect(page?.history.map((v) => v.label)).not.toContain(second)
    expect(page?.history.map((v) => v.label)).not.toContain(`${second}.9`)
    expect(page?.history[0]).toEqual({
      label: first,
      effectiveDate: '2026-12-01T00:00:00.000Z',
      changeSummary: `أول ${tag}`,
    })

    const hub = await loadPoliciesHub(payload)
    expect(hub.documents.find((d) => d.slug === SLUG)).toEqual({
      slug: SLUG,
      href: POLICY_PATHS[SLUG],
      title: `الإطار ${tag}`,
      version: page?.version,
    })
  })

  it('links the PDF once one is attached', async () => {
    const data = Buffer.from(
      '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\nxref\n0 3\n0000000000 65535 f \ntrailer<</Size 3/Root 1 0 R>>\nstartxref\n0\n%%EOF\n',
    )
    const doc = await payload.create({
      collection: 'documents',
      data: { title: `الإطار ${tag}` },
      file: { data, mimetype: 'application/pdf', name: `${tag}.pdf`, size: data.length },
      overrideAccess: true,
    })
    documentId = doc.id
    const live = await payload.findGlobal({ slug: SLUG, depth: 0, overrideAccess: true })
    await publish({ versionLabel: `${live.versionLabel}.1`, pdf: doc.id })
    const page = await loadPolicyPage(payload, SLUG)
    expect(page?.pdf?.url).toBeTruthy()
    expect(page?.pdf?.filesize).toBe(data.length)
    // Detach before cleanup: an attached document can't be deleted.
    await publish({ versionLabel: `${live.versionLabel}.2`, pdf: null })
  })

  it('lists the selection summaries of the dossiers readers can see', async () => {
    const shown = await dossier('inProduction', `ملخص ${tag}`)
    const hidden = await dossier('building', `ملخص خفي ${tag}`)
    const none = await dossier('complete', null)

    const { selections } = await loadPoliciesHub(payload)
    const codes = selections.map((s) => s.code)
    expect(codes).toContain(shown.code)
    expect(codes).not.toContain(hidden.code)
    expect(codes).not.toContain(none.code)
    const entry = selections.find((s) => s.code === shown.code)
    expect(entry).toMatchObject({
      href: `/d/${shown.code}`,
      title: `ملف ${tag} inProduction`,
      summary: `ملخص ${tag}`,
    })
    expect(Object.keys(entry ?? {}).sort()).toEqual([
      'code',
      'href',
      'selectedAt',
      'summary',
      'title',
    ])
  })
})
