'use client'

import { Button, toast, useAuth, useConfig, useDocumentInfo } from '@payloadcms/ui'
import { useState } from 'react'

import { ar } from '@/i18n/ar'

/** Super Admin only: clears another account's authenticator after a lost device. */
export function ResetTotpButton() {
  const { user } = useAuth<{ id: number; role?: string }>()
  const { id } = useDocumentInfo()
  const {
    config: {
      routes: { api },
      serverURL,
    },
  } = useConfig()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  if (user?.role !== 'superAdmin' || !id || id === user.id) return null

  const reset = async () => {
    setBusy(true)
    try {
      const res = await fetch(`${serverURL}${api}/users/${id}/reset-totp`, {
        method: 'POST',
        credentials: 'include',
      })
      if (!res.ok) throw new Error(String(res.status))
      toast.success(ar.admin.totpReset.done)
    } catch {
      toast.error(ar.admin.totpReset.failed)
    } finally {
      setBusy(false)
      setConfirming(false)
    }
  }

  return (
    <div className="field-type mk-totp-reset">
      <p className="mk-totp-reset__label">{ar.admin.totpReset.label}</p>
      <p className="field-description">{ar.admin.totpReset.description}</p>
      {confirming ? (
        <div className="mk-totp-reset__actions">
          <Button buttonStyle="error" size="small" disabled={busy} onClick={reset}>
            {ar.admin.totpReset.confirm}
          </Button>
          <Button
            buttonStyle="secondary"
            size="small"
            disabled={busy}
            onClick={() => setConfirming(false)}
          >
            {ar.admin.totpReset.cancel}
          </Button>
        </div>
      ) : (
        <Button buttonStyle="secondary" size="small" onClick={() => setConfirming(true)}>
          {ar.admin.totpReset.button}
        </Button>
      )}
    </div>
  )
}
