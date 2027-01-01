'use client'

import { Button } from '@payloadcms/ui'
import { useEffect, useId, useRef, useState } from 'react'

import { ar } from '@/i18n/ar'

const t = ar.users.invite.link

/**
 * A set-password link that couldn't be emailed, for the Super Admin to copy and hand over
 * (src/auth/invite.ts). It lives only in this view: leaving the page drops it.
 */
export function InviteLink({ link, onDone }: { link: string; onDone: () => void }) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [status, setStatus] = useState('')

  // The button that asked for the link is gone: focus lands on its answer.
  useEffect(() => input.current?.select(), [link])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setStatus(t.copied)
    } catch {
      input.current?.select()
      setStatus(t.copyFailed)
    }
  }

  return (
    <div className="mk-invite-link">
      <p className="mk-invite__intro" id={`${id}-intro`}>
        {t.intro}
      </p>
      <div className="mk-invite-link__field">
        <label htmlFor={id}>{t.field}</label>
        <input
          ref={input}
          id={id}
          type="text"
          dir="ltr"
          readOnly
          value={link}
          aria-describedby={`${id}-intro`}
          onFocus={(e) => e.currentTarget.select()}
        />
      </div>
      <p className="mk-invite-link__status" role="status">
        {status}
      </p>
      <div className="mk-invite__actions">
        <Button buttonStyle="primary" size="medium" onClick={copy}>
          {t.copy}
        </Button>
        <Button buttonStyle="secondary" size="medium" onClick={onDone}>
          {t.done}
        </Button>
      </div>
    </div>
  )
}
