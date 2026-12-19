import { after } from 'next/server'
import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  Payload,
  PayloadRequest,
} from 'payload'

import { relationId } from '@/access/roles'

import { KINDS, SEARCH_LOCALES, searchEnv, type SearchKind, TEXT_ATTRIBUTES } from './config'
import { docId, type SearchDocument } from './documents'
import { fold } from './fold'
import { ensureIndex, searchClient } from './index'
import {
  articleDoc,
  conceptDoc,
  conceptNames,
  indexContext,
  nodeDoc,
  nodeNames,
  placedAt,
  subtreeIds,
  visitorReq,
} from './load'

/*
 * Keeps the index in step with saves (P3-12). A hook only names what changed; the sync then
 * reads each entry as a visitor and puts it in the index, or takes it out when readers can no
 * longer read it. Inside a Next.js request it runs after the response, once the save is
 * committed, and once per request however many hooks fired. Elsewhere (scripts, tests) it runs
 * at once, reading inside the saving transaction. A failure is logged and never fails the
 * save: `pnpm search:reindex` rebuilds the index from the database.
 */

export type SyncTask =
  | { kind: SearchKind; id: number }
  /** A node that moved, or was approved or archived: its subtree's placements changed. */
  | { kind: 'subtree'; id: number }
  /** Names whose synonyms changed: the entries that mention them are synced again. */
  | { kind: 'names'; names: string[] }
  /** Every name of a concept, read when the sync runs. */
  | { kind: 'conceptNames'; id: number }

const PENDING = 'mk:search:pending'

const keyOf = (t: SyncTask) =>
  t.kind === 'names' ? `names:${[...t.names].sort().join('|')}` : `${t.kind}:${t.id}`

/** Whether this request syncs: search configured, not switched off, not the sync's own reads. */
const syncs = (req: PayloadRequest) => searchEnv().enabled && req.context.searchSync !== false

export async function scheduleSync(req: PayloadRequest, tasks: SyncTask[]): Promise<void> {
  if (!syncs(req) || !tasks.length) return
  const pending = req.context[PENDING] as Map<string, SyncTask> | undefined
  if (pending) {
    for (const t of tasks) pending.set(keyOf(t), t)
    return
  }
  const batch = new Map(tasks.map((t) => [keyOf(t), t]))
  const { payload } = req
  try {
    after(() => runSync(payload, [...batch.values()]))
    req.context[PENDING] = batch
  } catch {
    // Outside a request scope: no response to wait for.
    await runSync(payload, tasks, req)
  }
}

/** Names looked up per sync at most; a larger change is the reindex's job. */
const MAX_NAMES = 100

/** Runs the tasks; never throws. */
export async function runSync(
  payload: Payload,
  tasks: SyncTask[],
  within?: PayloadRequest,
): Promise<void> {
  const client = searchClient()
  if (!client) return
  const { index: uid } = searchEnv()
  try {
    await ensureIndex(client, uid)
    const index = client.index<SearchDocument>(uid)
    const req = await visitorReq(payload, within)
    const entries = new Map<string, { kind: SearchKind; id: number }>()
    const add = (kind: SearchKind, id: number) => entries.set(docId(kind, id), { kind, id })
    const names = new Set<string>()

    for (const t of tasks) {
      if (t.kind === 'subtree') {
        const ids = await subtreeIds(payload, req, t.id)
        const placed = await placedAt(payload, req, ids)
        ids.forEach((id) => add('node', id))
        placed.articles.forEach((id) => add('article', id))
        placed.concepts.forEach((id) => add('concept', id))
      } else if (t.kind === 'names') {
        t.names.forEach((n) => names.add(fold(n)))
      } else if (t.kind === 'conceptNames') {
        ;(await conceptNames(payload, req, t.id)).forEach((n) => names.add(fold(n)))
      } else {
        add(t.kind, t.id)
      }
    }

    // The entries that mention a changed name carry its synonyms: sync them again.
    for (const name of [...names].filter(Boolean).slice(0, MAX_NAMES)) {
      const { hits } = await index.search(`"${name.replace(/"/g, ' ')}"`, {
        attributesToSearchOn: [...TEXT_ATTRIBUTES],
        attributesToRetrieve: ['id'],
        locales: [...SEARCH_LOCALES],
        limit: 1000,
      })
      for (const { id } of hits) {
        const m = /^([a-z]+)-(\d+)$/.exec(id)
        if (m && (KINDS as readonly string[]).includes(m[1])) add(m[1] as SearchKind, Number(m[2]))
      }
    }

    if (!entries.size) return
    const ctx = await indexContext(payload, req)
    const load = { article: articleDoc, concept: conceptDoc, node: nodeDoc }
    const upsert: SearchDocument[] = []
    const remove: string[] = []
    for (const { kind, id } of entries.values()) {
      const doc = await load[kind](ctx, id)
      if (doc) upsert.push(doc)
      else remove.push(docId(kind, id))
    }
    if (upsert.length) await index.addDocuments(upsert)
    if (remove.length) await index.deleteDocuments(remove)
  } catch (err) {
    payload.logger.error({ err, msg: 'Search sync failed; run `pnpm search:reindex`.' })
  }
}

/* Hooks. Each returns the doc untouched. */

const wasOrIsPublished = (doc: { _status?: string | null }, prev?: { _status?: string | null }) =>
  doc._status === 'published' || prev?._status === 'published'

export const syncArticle: CollectionAfterChangeHook = async ({ doc, previousDoc, req }) => {
  // Draft saves (autosave included) over an unpublished article change nothing readers see.
  if (wasOrIsPublished(doc, previousDoc)) await scheduleSync(req, [{ kind: 'article', id: doc.id }])
  return doc
}

export const unsyncArticle: CollectionAfterDeleteHook = async ({ id, req, doc }) => {
  await scheduleSync(req, [{ kind: 'article', id: Number(id) }])
  return doc
}

/** A withdrawal takes its article out of search (P2-20). */
export const syncWithdrawal: CollectionAfterChangeHook = async ({ doc, req }) => {
  const article = relationId(doc.article)
  if (article != null) await scheduleSync(req, [{ kind: 'article', id: article }])
  return doc
}

const strings = (...values: unknown[]): string[] =>
  values.filter((v): v is string => typeof v === 'string' && v.trim() !== '')

export const syncConcept: CollectionAfterChangeHook = async ({ doc, previousDoc, req }) => {
  await scheduleSync(req, [
    { kind: 'concept', id: doc.id },
    { kind: 'conceptNames', id: doc.id },
    { kind: 'names', names: strings(previousDoc?.nameAr) },
  ])
  return doc
}

export const unsyncConcept: CollectionAfterDeleteHook = async ({ id, req, doc }) => {
  await scheduleSync(req, [
    { kind: 'concept', id: Number(id) },
    { kind: 'names', names: strings(doc?.nameAr) },
  ])
  return doc
}

/** A term changes its concept's names and synonyms; a moved term, both concepts'. */
const termTasks = (texts: unknown[], ...concepts: unknown[]): SyncTask[] => [
  ...[...new Set(concepts.map((c) => relationId(c as never)))]
    .filter((id): id is number => id != null)
    .flatMap((id) => [
      { kind: 'concept' as const, id },
      { kind: 'conceptNames' as const, id },
    ]),
  { kind: 'names', names: strings(...texts) },
]

export const syncTerm: CollectionAfterChangeHook = async ({ doc, previousDoc, req }) => {
  await scheduleSync(req, termTasks([previousDoc?.text], doc.concept, previousDoc?.concept))
  return doc
}

export const unsyncTerm: CollectionAfterDeleteHook = async ({ doc, req }) => {
  await scheduleSync(req, termTasks([doc?.text], doc?.concept))
  return doc
}

export const syncNode: CollectionAfterChangeHook = async ({ doc, previousDoc, req }) => {
  const moved =
    !previousDoc?.id ||
    previousDoc.status !== doc.status ||
    previousDoc.path !== doc.path ||
    relationId(previousDoc.parent) !== relationId(doc.parent)
  await scheduleSync(req, [
    moved ? { kind: 'subtree', id: doc.id } : { kind: 'node', id: doc.id },
    { kind: 'names', names: [...nodeNames(doc), ...nodeNames(previousDoc ?? {})] },
  ])
  return doc
}

export const unsyncNode: CollectionAfterDeleteHook = async ({ id, req, doc }) => {
  await scheduleSync(req, [
    { kind: 'node', id: Number(id) },
    { kind: 'names', names: doc ? nodeNames(doc) : [] },
  ])
  return doc
}
