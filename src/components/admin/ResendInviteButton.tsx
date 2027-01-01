'use client'

import { Button, toast, useAuth, useConfig, useDocumentInfo, useFormFields } from '@payloadcms/ui'
import { useState } from 'react'

import { ar } from '@/i18n/ar'

import { InviteLink } from './InviteLink'

const t = ar.users.invite

/**
 * On an account's page: email a fresh set-password link (the old one stops working).
 * Shown to Super Admin for other accounts and to an editor for their own reviewers; the
 * server checks the same (src/auth/invite.ts). When the email can't go out, the Super Admin
 * gets the link here to hand over.
 */
export function ResendInviteButton() {
  const { user } = useAuth<{ id: number; role?: string }>()
  const { id } = useDocumentInfo()
  const supervisor = useFormFields(([fields]) => fields.supervisor?.value)
  const active = useFormFields(([fields]) => fields.active?.value)
  const {
    config: {
      routes: { api },
      serverURL,
    },
  } = useConfig()
  const [busy, setBusy] = useState(false)
  const [link, setLink] = useState<string | null>(null)

  const supervisorId =
    supervisor && typeof supervisor === 'object' ? (supervisor as { id: number }).id : supervisor
  const allowed =
    user?.role === 'superAdmin' || (user?.role === 'editor' && supervisorId === user.id)
  if (!id || !user || id === user.id || !allowed || active === false) return null

  const send = async () => {
    setBusy(true)
    try {
      const res = await fetch(`${serverURL}${api}/users/${id}/invite`, {
        method: 'POST',
        credentials: 'include',
      })
      const body = (await res.json().catch(() => ({}))) as { message?: string; link?: string }
      if (!res.ok) throw new Error(body.message ?? t.errors.failed)
      if (body.link) setLink(body.link)
      else toast.success(t.resend.done)
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : t.errors.failed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="field-type mk-totp-reset">
      <p className="mk-totp-reset__label">{t.resend.label}</p>
      {!link && <p className="field-description">{t.resend.description}</p>}
      {link ? (
        <InviteLink link={link} onDone={() => setLink(null)} />
      ) : (
        <Button buttonStyle="secondary" size="small" disabled={busy} onClick={send}>
          {t.resend.button}
        </Button>
      )}
    </div>
  )
}
