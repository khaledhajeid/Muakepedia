// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ar } from '@/i18n/ar'
import { checkContact, OFFICE } from '@/lib/contact'
import type { RecipientGroup } from '@/lib/contactPage'

import { ContactForm } from './ContactForm'

const t = ar.contactPage

const recipients: RecipientGroup[] = [
  {
    group: 'editorial',
    title: 'هيئة التحرير العلمي',
    members: [
      { id: 7, name: 'سارة', role: 'محررة' },
      { id: 9, name: 'خالد', role: null },
    ],
  },
]

afterEach(() => {
  cleanup()
  window.history.replaceState(null, '', '/')
})

const fill = (values: Record<string, string>) => {
  for (const [label, value] of Object.entries(values)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
  }
}

const complete = {
  [t.name]: 'ليلى',
  [t.yourEmail]: 'reader@example.com',
  [t.subject]: 'سؤال',
  [t.message]: 'نص الرسالة',
}

describe('ContactForm', () => {
  it('lists the office first, then the members by group, by id', () => {
    render(<ContactForm recipients={recipients} send={vi.fn()} />)
    const select = screen.getByLabelText(t.to) as HTMLSelectElement
    expect(select.value).toBe(OFFICE)
    expect([...select.options].map((o) => [o.value, o.text])).toEqual([
      [OFFICE, t.office],
      ['7', 'سارة، محررة'],
      ['9', 'خالد'],
    ])
    expect(select.querySelector('optgroup')?.label).toBe('هيئة التحرير العلمي')
  })

  it('takes the member named in the address, and only one on the list', async () => {
    window.history.replaceState(null, '', '/?to=9')
    const { unmount } = render(<ContactForm recipients={recipients} send={vi.fn()} />)
    await waitFor(() => expect((screen.getByLabelText(t.to) as HTMLSelectElement).value).toBe('9'))
    unmount()
    window.history.replaceState(null, '', '/?to=12')
    render(<ContactForm recipients={recipients} send={vi.fn()} />)
    expect((screen.getByLabelText(t.to) as HTMLSelectElement).value).toBe(OFFICE)
  })

  it('names what is missing and focuses the first field at fault', () => {
    const send = vi.fn()
    render(<ContactForm recipients={recipients} send={send} />)
    fill({ [t.yourEmail]: 'not-an-email' })
    fireEvent.click(screen.getByRole('button', { name: t.send }))
    expect(send).not.toHaveBeenCalled()
    const name = screen.getByLabelText(t.name)
    expect(document.activeElement).toBe(name)
    expect(name.getAttribute('aria-invalid')).toBe('true')
    expect(screen.getAllByText(t.required)).toHaveLength(3)
    expect(screen.getByText(t.invalidEmail)).toBeTruthy()
  })

  it('sends the message to the chosen recipient, trimmed, then thanks the reader', async () => {
    const send = vi.fn().mockResolvedValue(undefined)
    render(<ContactForm recipients={recipients} send={send} />)
    fireEvent.change(screen.getByLabelText(t.to), { target: { value: '7' } })
    fill({ ...complete, [t.name]: '  ليلى ' })
    fireEvent.click(screen.getByRole('button', { name: t.send }))
    await screen.findByText(t.sent)
    expect(send).toHaveBeenCalledWith({
      to: '7',
      name: 'ليلى',
      email: 'reader@example.com',
      subject: 'سؤال',
      message: 'نص الرسالة',
    })
  })

  it('keeps the text and says so when sending fails', async () => {
    const send = vi.fn().mockRejectedValue(new Error('down'))
    render(<ContactForm recipients={recipients} send={send} />)
    fill(complete)
    fireEvent.click(screen.getByRole('button', { name: t.send }))
    await screen.findByText(t.sendFailed)
    expect((screen.getByLabelText(t.message) as HTMLTextAreaElement).value).toBe('نص الرسالة')
  })
})

describe('checkContact', () => {
  const ok = { to: OFFICE, name: 'ليلى', email: 'r@example.com', subject: 'س', message: 'ن' }

  it('accepts a complete message to the office or a member id', () => {
    expect(checkContact(ok)).toEqual({})
    expect(checkContact({ ...ok, to: '42' })).toEqual({})
  })

  it('rejects an unknown recipient shape, blanks, a bad email and long text', () => {
    expect(checkContact({ ...ok, to: 'admin@example.com' })).toEqual({ to: 'recipient' })
    expect(checkContact({ ...ok, to: '0' })).toEqual({ to: 'recipient' })
    expect(checkContact({ ...ok, name: ' ', email: 'r@x' })).toEqual({
      name: 'required',
      email: 'email',
    })
    expect(checkContact({ ...ok, subject: 'x'.repeat(201), message: 'x'.repeat(5001) })).toEqual({
      subject: 'long',
      message: 'long',
    })
  })
})
