import {
  APIError,
  ValidationError,
  type CollectionBeforeOperationHook,
  type Endpoint,
  type PayloadHandler,
  type Plugin,
} from 'payload'

import { ar } from '@/i18n/ar'

/*
 * Direct-to-R2 uploads ask `/api/storage-s3-generate-signed-url` for a presigned PUT. That
 * endpoint signs whatever content type the browser names (it only refuses SVG and XML), so
 * a signed-in account could otherwise put HTML or scripts on the public media domain
 * without ever creating a Media record. This guard checks the request against the upload
 * collection's own allowlist before the URL is signed.
 */

const EXTENSIONS: Record<string, readonly string[]> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
  'image/avif': ['avif'],
  'image/gif': ['gif'],
  'application/pdf': ['pdf'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
}

export type ClientUploadRequest = {
  collectionSlug?: unknown
  mimeType?: unknown
  filename?: unknown
}

/** Folder a collection's direct uploads are signed for, whatever the browser asks. */
export type FolderByCollection = Record<string, string>

/** Accepted types for each upload collection, by slug; a collection not listed accepts nothing. */
export type AllowedByCollection = Record<string, readonly string[]>

/** Whether a requested client upload names an allowed type, with a matching file extension. */
export function clientUploadAllowed(
  body: ClientUploadRequest,
  allowed: readonly string[],
): boolean {
  const { mimeType, filename } = body
  if (typeof mimeType !== 'string' || typeof filename !== 'string') return false
  const type = mimeType.split(';')[0]!.trim().toLowerCase()
  if (!allowed.includes(type)) return false
  const ext = filename.split('.').pop()?.toLowerCase()
  return Boolean(ext && filename.includes('.') && EXTENSIONS[type]?.includes(ext))
}

/**
 * `beforeOperation` hook for an upload collection: the same check on files sent through the
 * server (P5-05). Payload then checks the contents against the collection's types, but keeps
 * the name it was given, so a real PDF could be stored, and downloaded, as `report.html`.
 */
export const uploadNameMatches =
  (allowed: readonly string[]): CollectionBeforeOperationHook =>
  ({ args, collection, operation, req }) => {
    if ((operation !== 'create' && operation !== 'update') || !req.file) return args
    const { mimetype, name } = req.file
    if (!clientUploadAllowed({ mimeType: mimetype, filename: name }, allowed)) {
      throw new ValidationError({
        collection: collection.slug,
        errors: [{ path: 'file', message: ar.media.errors.fileType }],
        req,
      })
    }
    return args
  }

/**
 * Wraps a signed-URL handler so it only signs uploads `clientUploadAllowed` accepts for the
 * collection the request names.
 */
export function guardSignedURLHandler(
  handler: PayloadHandler,
  allowed: AllowedByCollection,
  folders: FolderByCollection = {},
): PayloadHandler {
  return async (req) => {
    const body = ((await req.json?.()) ?? {}) as ClientUploadRequest
    const slug = typeof body.collectionSlug === 'string' ? body.collectionSlug : ''
    const types = Object.hasOwn(allowed, slug) ? allowed[slug]! : []
    if (!clientUploadAllowed(body, types)) {
      throw new APIError('This file type is not accepted.', 400)
    }
    // Media starts in the folder the public domain blocks (src/lib/mediaPlacement.ts).
    if (Object.hasOwn(folders, slug)) (body as Record<string, unknown>).docPrefix = folders[slug]
    // The body stream is spent; hand the parsed body to the wrapped handler.
    req.json = async () => body
    return handler(req)
  }
}

/**
 * Plugin, placed after the storage plugin: guards every endpoint registered under `path`.
 * Fails the build if the endpoint is missing while `required`, so a renamed endpoint in a
 * future storage-s3 can't silently drop the check.
 */
export const guardClientUploads =
  ({
    path,
    allowed,
    folders,
    required,
  }: {
    path: string
    allowed: AllowedByCollection
    folders?: FolderByCollection
    required: boolean
  }): Plugin =>
  (config) => {
    let found = false
    const endpoints = (config.endpoints ?? []).map((endpoint): Endpoint => {
      if (!endpoint.path.startsWith(path)) return endpoint
      found = true
      return { ...endpoint, handler: guardSignedURLHandler(endpoint.handler, allowed, folders) }
    })
    if (required && !found) throw new Error(`Client upload endpoint ${path} not found`)
    return { ...config, endpoints }
  }
