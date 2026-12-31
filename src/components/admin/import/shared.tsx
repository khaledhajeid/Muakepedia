'use client'

import { Button, useConfig } from '@payloadcms/ui'
import { useEffect, useMemo, useRef } from 'react'

import { ar } from '@/i18n/ar'
import type { Api } from '@/import/api'
import { ImportFileError } from '@/import/word'

/** The site's API, and the address of a document's page in the admin. */
export function useApi() {
  const {
    config: {
      routes: { admin, api },
      serverURL,
    },
  } = useConfig()
  return useMemo(
    () => ({
      api: { base: `${serverURL}${api}` } satisfies Api,
      href: (collection: string, id: number) => `${admin}/collections/${collection}/${id}`,
    }),
    [admin, api, serverURL],
  )
}

export const fileProblem = (error: unknown) =>
  ar.import.fileErrors[error instanceof ImportFileError ? error.problem : 'unreadable']

/** Asks before the page is left while documents are being saved. */
export function useLeaveWarning(active: boolean) {
  useEffect(() => {
    if (!active) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [active])
}

/** A button that opens the file picker. The same file can be chosen again once corrected. */
export function FilePicker({
  label,
  accept,
  multiple,
  disabled,
  onFiles,
}: {
  label: string
  accept: string
  multiple?: boolean
  disabled?: boolean
  onFiles: (files: File[]) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button
        buttonStyle="primary"
        size="medium"
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        hidden
        aria-label={label}
        accept={accept}
        multiple={multiple}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          if (files.length) onFiles(files)
        }}
      />
    </>
  )
}
