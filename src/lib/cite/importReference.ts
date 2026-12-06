import { normalizeDoi } from '@/lib/csl'

import { lookupDoi } from './doi'
import {
  detectImport,
  fromCsl,
  IMPORT_MAX_CHARS,
  type Imported,
  type ImportError,
  type ImportKind,
  parseCitationText,
} from './import'

export type ImportResult =
  ({ ok: true; kind: ImportKind } & Imported) | { ok: false; error: ImportError }

/**
 * A pasted DOI, BibTeX entry or RIS record as the References form's fields. One reference at
 * a time: a paste holding several is refused, so each is checked before it is saved.
 */
export async function importReference(
  input: string,
  fetcher: typeof fetch = fetch,
): Promise<ImportResult> {
  const text = input.trim()
  if (!text) return { ok: false, error: 'empty' }
  if (text.length > IMPORT_MAX_CHARS) return { ok: false, error: 'tooLong' }
  const kind = detectImport(text)
  if (!kind) return { ok: false, error: 'unrecognized' }

  if (kind === 'doi') {
    const found = await lookupDoi(normalizeDoi(text)!, fetcher)
    if (!found.ok) return found
    const imported = fromCsl(found.item)
    // The DOI asked for, should the registry's own record lack it.
    imported.data.doi ??= normalizeDoi(text)
    return { ok: true, kind, ...imported }
  }

  let items
  try {
    items = parseCitationText(text, kind)
  } catch {
    return { ok: false, error: 'parse' }
  }
  if (!items.length) return { ok: false, error: 'parse' }
  if (items.length > 1) return { ok: false, error: 'many' }
  return { ok: true, kind, ...fromCsl(items[0]!) }
}
