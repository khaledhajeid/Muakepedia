import { CopyObjectCommand, DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { randomUUID } from 'node:crypto'

import { after } from 'next/server'
import type {
  CollectionAfterChangeHook,
  CollectionBeforeOperationHook,
  PayloadRequest,
  Plugin,
} from 'payload'

/*
 * Where a Media file lives on R2 follows its review status (PLAN §8 "reviewer uploads
 * pending"). The bucket's public domain serves `media/…`, but a Cloudflare WAF rule blocks
 * `media/pending/…` (docs/OPERATIONS.md), so a reviewer's upload can't be fetched by anyone
 * until an editor approves it:
 *
 * - every upload lands in `media/pending/` (direct uploads are signed for that folder only,
 *   see clientUploadGuard.ts);
 * - once the record is `approved`, its files are copied to `media/` and the record pointed
 *   there; setting it back to pending moves them back;
 * - staff see pending files through Payload's file route, which checks read access and then
 *   redirects to a short-lived signed R2 link (payload.config.ts).
 *
 * Without R2 (local development) files stay on disk behind the same read access.
 */

export const PUBLIC_PREFIX = 'media'
export const PENDING_PREFIX = 'media/pending'

export type StoredMedia = {
  id: number
  status?: string | null
  filename?: string | null
  prefix?: string | null
  _objectKey?: string | null
  sizes?: Record<string, { filename?: string | null } | null | undefined> | null
}

export const prefixFor = (status: string | null | undefined): string =>
  status === 'approved' ? PUBLIC_PREFIX : PENDING_PREFIX

export const isPendingPrefix = (prefix: string | null | undefined): boolean =>
  prefix === PENDING_PREFIX || Boolean(prefix?.startsWith(`${PENDING_PREFIX}/`))

const folder = (prefix: string, objectKey?: string | null) =>
  [prefix, objectKey].filter(Boolean).join('/')

/** Object keys to copy so the record's files sit under `to`, original and every size. */
export function plannedMoves(doc: StoredMedia, to: string): { from: string; to: string }[] {
  const from = doc.prefix ?? ''
  if (from === to || !doc.filename) return []
  const names = [
    doc.filename,
    ...Object.values(doc.sizes ?? {}).map((size) => size?.filename ?? null),
  ].filter((name): name is string => Boolean(name))
  return [...new Set(names)].map((name) => ({
    from: `${folder(from, doc._objectKey)}/${name}`,
    to: `${folder(to, doc._objectKey)}/${name}`,
  }))
}

export type R2Target = { client: Pick<S3Client, 'send'>; bucket: string }

let shared: R2Target | null | undefined
/** The bucket client, or null without R2 (local development, tests). */
export function r2(): R2Target | null {
  if (shared !== undefined) return shared
  const bucket = process.env.R2_BUCKET
  shared = bucket
    ? {
        bucket,
        client: new S3Client({
          region: 'auto',
          endpoint: process.env.R2_ENDPOINT,
          forcePathStyle: true,
          credentials: {
            accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
            secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
          },
        }),
      }
    : null
  return shared
}

/** CopySource is `bucket/key`, URL-encoded (keys may hold Arabic and spaces). */
const copySource = (bucket: string, key: string) =>
  `${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`

/**
 * Runs `task` once the request is answered (so after its transaction commits), or detached
 * outside a request (scripts), where it may run before the commit and so find the record
 * unchanged and keep the old copies: safe, but an un-approval made from a script leaves the
 * public copies in place until removed by hand.
 */
function later(task: () => Promise<void>): void {
  try {
    after(task)
  } catch {
    void task()
  }
}

/**
 * Moves a record's files to the folder its status calls for. Copies first (a failure fails
 * the save, which rolls back), points the record there, and removes the old copies only after
 * the request, and only if the record still points away from them.
 */
export async function placeMedia(
  req: PayloadRequest,
  doc: StoredMedia,
  target: R2Target | null = r2(),
): Promise<string | null | undefined> {
  if (!target) return doc.prefix
  const to = prefixFor(doc.status)
  const moves = plannedMoves(doc, to)
  if (moves.length === 0) return doc.prefix
  for (const move of moves) {
    await target.client.send(
      new CopyObjectCommand({
        Bucket: target.bucket,
        CopySource: copySource(target.bucket, move.from),
        Key: move.to,
      }),
    )
  }
  await req.payload.db.updateOne({
    collection: 'media',
    id: doc.id,
    data: { prefix: to },
    req,
  })
  const { payload } = req
  later(async () => {
    try {
      const now = (await payload.db.findOne({
        collection: 'media',
        where: { id: { equals: doc.id } },
      })) as StoredMedia | null
      // Rolled back (or moved again): the old keys may be the live ones; leave them.
      if (now && now.prefix !== to) return
      for (const move of moves) {
        await target.client.send(new DeleteObjectCommand({ Bucket: target.bucket, Key: move.from }))
      }
    } catch (err) {
      payload.logger.error({ err, msg: 'Removing moved media files failed', id: doc.id })
    }
  })
  return to
}

const placeAfterChange: CollectionAfterChangeHook = async ({ doc, req }) => {
  const prefix = await placeMedia(req, doc as StoredMedia)
  return prefix === doc.prefix ? doc : { ...doc, prefix }
}

/**
 * New files start in the blocked folder, whoever sends them and however: on create, and on an
 * update that replaces the file (approval moves them out again after the save). Each new
 * server-side upload also gets its own random folder, as direct uploads already do, so two
 * records' files never share a key and a move can't land on another record's file. Payload
 * has already dropped any caller-sent `_objectKey`; one present here came from a verified
 * direct-upload receipt.
 */
const startPending: CollectionBeforeOperationHook = ({ args, operation, req }) => {
  const replacesFile = operation === 'update' && Boolean(req.file)
  if (operation !== 'create' && !replacesFile) return args
  const data = (args as { data?: Record<string, unknown> }).data
  if (!data) return args
  return {
    ...args,
    data: {
      ...data,
      prefix: PENDING_PREFIX,
      ...(operation === 'create' && { _objectKey: data._objectKey ?? randomUUID() }),
    },
  }
}

/**
 * Plugin, placed after the storage plugin and only with R2: uploads start pending (before
 * the storage plugin resolves the prefix) and move once stored (after it has uploaded).
 */
export const mediaPlacement =
  ({ enabled }: { enabled: boolean }): Plugin =>
  (config) =>
    !enabled
      ? config
      : {
          ...config,
          collections: (config.collections ?? []).map((collection) =>
            collection.slug !== 'media'
              ? collection
              : {
                  ...collection,
                  hooks: {
                    ...collection.hooks,
                    beforeOperation: [startPending, ...(collection.hooks?.beforeOperation ?? [])],
                    afterChange: [...(collection.hooks?.afterChange ?? []), placeAfterChange],
                  },
                },
          ),
        }
