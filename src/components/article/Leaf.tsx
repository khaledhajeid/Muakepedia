'use client'

import { type ReactNode, useEffect, useId, useRef } from 'react'

import { ar } from '@/i18n/site'

import { Icon } from './icons'

/**
 * A leaf the reader summons over the article (the Printed-Leaf exception, DESIGN.md): a
 * native modal `<dialog>`, so focus stays inside, the page beneath is inert, Escape closes
 * it and focus returns to the control that opened it. Clicking the dimmed page around it
 * closes it too.
 */
export function Leaf({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className="mk-leaf"
      aria-labelledby={titleId}
      // Escape and close() both end here; the parent's state follows.
      onClose={onClose}
      // Safari does not close a dialog on Escape from a text area.
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        // The dialog itself is hit only on its backdrop: the content fills it.
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="mk-leaf__body">
        <header className="mk-leaf__head">
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            className="mk-leaf__close"
            aria-label={ar.articleActions.close}
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
