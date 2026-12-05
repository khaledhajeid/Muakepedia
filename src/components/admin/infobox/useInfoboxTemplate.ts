'use client'

import { useConfig, useFormFields } from '@payloadcms/ui'
import { useEffect, useState } from 'react'

import type { InfoboxFieldSpec } from '@/lib/infobox'

export type TemplateDoc = { id: number; name: string; fields: InfoboxFieldSpec[] }

// One request per template per page: every row's key picker and label asks for it.
const cache = new Map<string, Promise<TemplateDoc | null>>()

const idOf = (value: unknown): string | null => {
  if (typeof value === 'number' || (typeof value === 'string' && value)) return String(value)
  if (value && typeof value === 'object' && 'id' in value)
    return idOf((value as { id: unknown }).id)
  return null
}

/**
 * The infobox template the article form currently names (`infoboxTemplate`), loaded from the
 * API: `undefined` while loading, `null` when none is chosen or it can't be read.
 */
export function useInfoboxTemplate(): TemplateDoc | null | undefined {
  const { config } = useConfig()
  const id = idOf(useFormFields(([f]) => f.infoboxTemplate?.value))
  const [loaded, setLoaded] = useState<{ id: string; doc: TemplateDoc | null } | null>(null)

  useEffect(() => {
    if (!id) return
    let live = true
    let request = cache.get(id)
    if (!request) {
      const url = `${config.serverURL}${config.routes.api}/infobox-templates/${encodeURIComponent(id)}?depth=0`
      request = fetch(url, { credentials: 'include' })
        .then((res) => (res.ok ? (res.json() as Promise<TemplateDoc>) : null))
        .catch(() => null)
      cache.set(id, request)
      // A failed read is retried next time rather than remembered.
      void request.then((doc) => doc || cache.delete(id))
    }
    void request.then((doc) => live && setLoaded({ id, doc }))
    return () => {
      live = false
    }
  }, [id, config.serverURL, config.routes.api])

  if (!id) return null
  return loaded?.id === id ? loaded.doc : undefined
}
