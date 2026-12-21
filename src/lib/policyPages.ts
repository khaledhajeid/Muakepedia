import type { Payload } from 'payload'

import { relationId } from '@/access/roles'
import type { BodyData } from '@/components/body/render'
import { POLICIES_PATH } from '@/components/site/nav'
import { POLICY_DOCUMENTS, type PolicyDocument } from '@/globals/EditorialPolicy'
import { ar } from '@/i18n/ar'
import type { EditorialPolicy } from '@/payload-types'

import { loadBodyData } from './body/load'
import { publicPaths } from './publicPaths'

/*
 * The policy pages (P3-17; PLAN §3.7): the editorial and scientific policy (Doc 2), the
 * theoretical framework (Doc 1), and the policies page that lists them with the published
 * summaries of the dossier selection decisions (Doc 1 §6; Doc 2 §4.5).
 *
 * A document is read as a visitor, so a draft never comes back: a document reaches the site
 * only once the Super Admin publishes it (the v0.1 drafts wait for approval). Its earlier
 * versions are read past access, since `readVersions` is the Super Admin's, but only the
 * published ones and only what was public when they were live: number, date and summary.
 */

const visitor = { overrideAccess: false as const }

const text = (v: string | null | undefined) => v?.trim() || null

/** Where each document lives on the site. */
export const POLICY_PATHS: Record<PolicyDocument, string> = {
  'editorial-policy': '/السياسة-التحريرية',
  'theoretical-framework': '/الإطار-النظري',
}

/** The policies page: the documents and the selection decisions. */
export { POLICIES_PATH }

export type PolicyVersion = {
  label: string
  effectiveDate: string
  changeSummary: string | null
}

export type PolicyPdf = { url: string; filesize: number | null }

export type PolicyPage = {
  slug: PolicyDocument
  title: string
  version: PolicyVersion
  body: EditorialPolicy['body']
  bodyData: BodyData
  pdf: PolicyPdf | null
  /** Earlier published versions, newest first; the current one is not among them. */
  history: PolicyVersion[]
}

type Live = Pick<
  EditorialPolicy,
  'title' | 'versionLabel' | 'effectiveDate' | 'changeSummary' | 'body' | 'pdf' | '_status'
>

/** The published document as a visitor reads it, or null before the first publication. */
async function readLive(payload: Payload, slug: PolicyDocument): Promise<Live | null> {
  const live = (await payload.findGlobal({ slug, depth: 0, draft: false, ...visitor })) as Live
  return live?._status === 'published' && text(live.versionLabel) && live.effectiveDate
    ? live
    : null
}

const versionOf = (v: Partial<Live>): PolicyVersion | null =>
  text(v.versionLabel) && v.effectiveDate
    ? {
        label: text(v.versionLabel) as string,
        effectiveDate: v.effectiveDate,
        changeSummary: text(v.changeSummary),
      }
    : null

/** Published versions other than the current one, newest first, one per version number. */
async function loadHistory(
  payload: Payload,
  slug: PolicyDocument,
  current: string,
): Promise<PolicyVersion[]> {
  const { docs } = await payload.findGlobalVersions({
    slug,
    depth: 0,
    where: { 'version._status': { equals: 'published' } },
    sort: '-createdAt',
    limit: 100,
    overrideAccess: true,
  })
  const seen = new Set([current])
  const history: PolicyVersion[] = []
  for (const doc of docs) {
    const version = versionOf(doc.version as Partial<Live>)
    if (!version || seen.has(version.label)) continue
    seen.add(version.label)
    history.push(version)
  }
  return history
}

async function loadPdf(payload: Payload, id: number | null): Promise<PolicyPdf | null> {
  if (id == null) return null
  const doc = await payload
    .findByID({
      collection: 'documents',
      id,
      depth: 0,
      select: { url: true, filename: true, filesize: true, mimeType: true },
      ...visitor,
    })
    .catch(() => null)
  return doc?.url && doc.mimeType === 'application/pdf'
    ? { url: doc.url, filesize: doc.filesize ?? null }
    : null
}

export async function loadPolicyPage(
  payload: Payload,
  slug: PolicyDocument,
): Promise<PolicyPage | null> {
  const live = await readLive(payload, slug)
  const version = live && versionOf(live)
  if (!live || !version) return null
  const body = live.body ?? null
  const [bodyData, pdf, history] = await Promise.all([
    loadBodyData(payload, { body, references: [] }),
    loadPdf(payload, relationId(live.pdf ?? null)),
    loadHistory(payload, slug, version.label),
  ])
  return {
    slug,
    title: text(live.title) ?? ar.sitePages.policy.documents[slug].label,
    version,
    body,
    bodyData,
    pdf,
    history,
  }
}

export type PolicyEntry = {
  slug: PolicyDocument
  href: string
  title: string
  version: PolicyVersion
}

export type SelectionSummary = {
  code: string
  href: string
  title: string
  summary: string
  selectedAt: string | null
}

export type PoliciesHub = { documents: PolicyEntry[]; selections: SelectionSummary[] }

/**
 * The published summaries of selection decisions: one per dossier readers can see (past the
 * production gate), newest selection first. The deliberation, scores and assessors stay in
 * the staff-only decision record.
 */
async function loadSelections(payload: Payload): Promise<SelectionSummary[]> {
  const { docs } = await payload.find({
    collection: 'dossiers',
    where: { selectionSummary: { exists: true } },
    sort: '-selectedAt',
    depth: 0,
    limit: 200,
    pagination: false,
    select: { code: true, titleAr: true, selectionSummary: true, selectedAt: true },
    ...visitor,
  })
  return docs.flatMap((d) => {
    const summary = text(d.selectionSummary)
    return d.code && summary
      ? [
          {
            code: d.code,
            href: publicPaths.dossier(d.code),
            title: d.titleAr,
            summary,
            selectedAt: d.selectedAt ?? null,
          },
        ]
      : []
  })
}

export async function loadPoliciesHub(payload: Payload): Promise<PoliciesHub> {
  const [lives, selections] = await Promise.all([
    Promise.all(POLICY_DOCUMENTS.map((slug) => readLive(payload, slug))),
    loadSelections(payload),
  ])
  const documents = POLICY_DOCUMENTS.flatMap((slug, i) => {
    const live = lives[i]
    const version = live && versionOf(live)
    return live && version
      ? [
          {
            slug,
            href: POLICY_PATHS[slug],
            title: text(live.title) ?? ar.sitePages.policy.documents[slug].label,
            version,
          },
        ]
      : []
  })
  return { documents, selections }
}
