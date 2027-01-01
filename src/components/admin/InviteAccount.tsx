'use client'

import { Button, SelectInput, TextInput, toast, useAuth, useConfig } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'

import { ar } from '@/i18n/ar'

import { InviteLink } from './InviteLink'

const t = ar.users.invite

type Editor = { id: number; email: string; name?: string | null }

/**
 * Above the users list: invite a new account by email. Editors invite reviewers they
 * supervise; Super Admin also picks the role and, for a reviewer, the supervising editor.
 * The server decides what an invite may create (src/auth/invite.ts).
 */
export function InviteAccount() {
  const { user } = useAuth<{ id: number; role?: string }>()
  const {
    config: {
      routes: { api },
      serverURL,
    },
  } = useConfig()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'reviewer' | 'editor'>('reviewer')
  const [supervisor, setSupervisor] = useState('')
  const [editors, setEditors] = useState<Editor[]>([])
  const [error, setError] = useState<string | null>(null)
  const [handOver, setHandOver] = useState<{ email: string; link: string } | null>(null)

  const isSuperAdmin = user?.role === 'superAdmin'

  useEffect(() => {
    if (!open || !isSuperAdmin) return
    const query = new URLSearchParams({
      'where[role][equals]': 'editor',
      'where[active][not_equals]': 'false',
      limit: '200',
      depth: '0',
      sort: 'name',
    })
    fetch(`${serverURL}${api}/users?${query}`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : { docs: [] }))
      .then((body: { docs?: Editor[] }) => setEditors(body.docs ?? []))
      .catch(() => setEditors([]))
  }, [open, isSuperAdmin, api, serverURL])

  if (user?.role !== 'superAdmin' && user?.role !== 'editor') return null

  const reset = () => {
    setName('')
    setEmail('')
    setRole('reviewer')
    setSupervisor('')
    setError(null)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`${serverURL}${api}/users/invite`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email,
          ...(isSuperAdmin && {
            role,
            supervisor: role === 'reviewer' && supervisor ? Number(supervisor) : null,
          }),
        }),
      })
      const body = (await res.json().catch(() => ({}))) as {
        message?: string
        sent?: boolean
        link?: string
      }
      if (!res.ok) {
        setError(body.message ?? t.errors.failed)
        return
      }
      if (body.sent) toast.success(t.sent)
      else if (body.link) setHandOver({ email: email.trim(), link: body.link })
      else toast.warning(t.createdNotSent)
      reset()
      setOpen(false)
      router.refresh()
    } catch {
      setError(t.errors.failed)
    } finally {
      setBusy(false)
    }
  }

  if (handOver) {
    return (
      <div className="mk-invite mk-invite--open">
        <h2 className="mk-invite__title">{t.link.title(handOver.email)}</h2>
        <InviteLink link={handOver.link} onDone={() => setHandOver(null)} />
      </div>
    )
  }

  if (!open) {
    return (
      <div className="mk-invite">
        <Button buttonStyle="secondary" size="medium" onClick={() => setOpen(true)}>
          {t.open}
        </Button>
      </div>
    )
  }

  const editorLabel = (e: Editor) => (e.name ? `${e.name} (${e.email})` : e.email)

  return (
    <form className="mk-invite mk-invite--open" onSubmit={submit} noValidate>
      <h2 className="mk-invite__title">{t.title}</h2>
      <p className="mk-invite__intro">
        {t.intro} {!isSuperAdmin && t.editorIntro}
      </p>
      <div className="mk-invite__fields">
        <TextInput
          path="invite-name"
          label={t.name}
          value={name}
          onChange={(e: ChangeEvent<HTMLInputElement>) => setName(e.target.value)}
          htmlAttributes={{ autoComplete: 'off' }}
        />
        <TextInput
          path="invite-email"
          label={t.email}
          required
          value={email}
          onChange={(e: ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)}
          htmlAttributes={{ autoComplete: 'off' }}
          rtl={false}
        />
        {isSuperAdmin && (
          <SelectInput
            name="invite-role"
            path="invite-role"
            label={t.role}
            value={role}
            isClearable={false}
            options={[
              { value: 'reviewer', label: t.roles.reviewer },
              { value: 'editor', label: t.roles.editor },
            ]}
            onChange={(option) => {
              const value = (option as { value?: string } | null)?.value
              setRole(value === 'editor' ? 'editor' : 'reviewer')
            }}
          />
        )}
        {isSuperAdmin && role === 'reviewer' && (
          <SelectInput
            name="invite-supervisor"
            path="invite-supervisor"
            label={t.supervisor}
            required
            placeholder={t.supervisorPick}
            value={supervisor}
            options={editors.map((e) => ({ value: String(e.id), label: editorLabel(e) }))}
            onChange={(option) =>
              setSupervisor(String((option as { value?: string } | null)?.value ?? ''))
            }
          />
        )}
      </div>
      {error && (
        <p className="mk-invite__error" role="alert">
          {error}
        </p>
      )}
      <div className="mk-invite__actions">
        <Button type="submit" buttonStyle="primary" size="medium" disabled={busy || !email}>
          {t.submit}
        </Button>
        <Button
          buttonStyle="secondary"
          size="medium"
          disabled={busy}
          onClick={() => {
            reset()
            setOpen(false)
          }}
        >
          {t.cancel}
        </Button>
      </div>
    </form>
  )
}
