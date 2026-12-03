import { APIError, type Endpoint, type PayloadHandler, type Plugin } from 'payload'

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
}

export type ClientUploadRequest = { mimeType?: unknown; filename?: unknown }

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

/** Wraps a signed-URL handler so it only signs uploads `clientUploadAllowed` accepts. */
export function guardSignedURLHandler(
  handler: PayloadHandler,
  allowed: readonly string[],
): PayloadHandler {
  return async (req) => {
    const body = ((await req.json?.()) ?? {}) as ClientUploadRequest
    if (!clientUploadAllowed(body, allowed)) {
      throw new APIError('This file type is not accepted.', 400)
    }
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
    required,
  }: {
    path: string
    allowed: readonly string[]
    required: boolean
  }): Plugin =>
  (config) => {
    let found = false
    const endpoints = (config.endpoints ?? []).map((endpoint): Endpoint => {
      if (!endpoint.path.startsWith(path)) return endpoint
      found = true
      return { ...endpoint, handler: guardSignedURLHandler(endpoint.handler, allowed) }
    })
    if (required && !found) throw new Error(`Client upload endpoint ${path} not found`)
    return { ...config, endpoints }
  }
