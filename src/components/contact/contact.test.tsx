// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ar } from '@/i18n/site'
import { checkContact, OFFICE, type SendContact } from '@/lib/contact'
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

// Turnstile stands in: it hands over a token as soon as it is drawn.
const turnstile = { render: vi.fn(), reset: vi.fn(), remove: vi.fn() }
beforeEach(() => {
  turnstile.render.mockImplementation((_el: HTMLElement, o: { callback: (t: string) => void }) => {
    o.callback('token-1')
    return 'widget-1'
  })
  window.turnstile = turnstile
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  delete window.turnstile
  window.history.replaceState(null, '', '/')
})

const ok: SendContact = async () => ({ ok: true })

/** The form, and the reader starting to write, which draws Turnstile. */
const mount = async (send: SendContact = ok) => {
  const view = render(<ContactForm recipients={recipients} send={send} siteKey="site-key" />)
  await act(async () => {
    fireEvent.focus(screen.getByLabelText(t.name))
  })
  return view
}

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
  it('loads Turnstile only once the reader starts writing', async () => {
    render(<ContactForm recipients={recipients} send={ok} siteKey="site-key" />)
    expect(turnstile.render).not.toHaveBeenCalled()
    expect(screen.queryByRole('group', { name: t.verify })).toBeNull()
    await act(async () => {
      fireEvent.change(screen.getByLabelText(t.subject), { target: { value: 'س' } })
    })
    expect(turnstile.render).toHaveBeenCalledTimes(1)
  })

  it('lists the office first, then the members by group, by id', async () => {
    await mount()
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
    const { unmount } = await mount()
    await waitFor(() => expect((screen.getByLabelText(t.to) as HTMLSelectElement).value).toBe('9'))
    unmount()
    window.history.replaceState(null, '', '/?to=12')
    await mount()
    expect((screen.getByLabelText(t.to) as HTMLSelectElement).value).toBe(OFFICE)
  })

  it('names what is missing and focuses the first field at fault', async () => {
    const send = vi.fn(ok)
    await mount(send)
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
    const send = vi.fn(ok)
    await mount(send)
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
      token: 'token-1',
    })
    expect(turnstile.render.mock.calls[0][1]).toMatchObject({
      sitekey: 'site-key',
      action: 'contact',
      language: 'ar',
    })
  })

  it('keeps the text and says so when sending fails', async () => {
    const send = vi.fn().mockRejectedValue(new Error('down'))
    await mount(send)
    fill(complete)
    fireEvent.click(screen.getByRole('button', { name: t.send }))
    await screen.findByText(t.sendFailed)
    expect((screen.getByLabelText(t.message) as HTMLTextAreaElement).value).toBe('نص الرسالة')
  })

  it.each([
    ['limited', t.limited],
    ['verify', t.verifyFailed],
    ['invalid', t.invalid],
    ['unavailable', t.sendFailed],
  ] as const)(
    'names the refusal %s, keeps the text and asks for a fresh token',
    async (reason, text) => {
      const send = vi.fn<SendContact>(async () => ({ ok: false, reason }))
      await mount(send)
      fill(complete)
      fireEvent.click(screen.getByRole('button', { name: t.send }))
      await screen.findByText(text)
      expect((screen.getByLabelText(t.message) as HTMLTextAreaElement).value).toBe('نص الرسالة')
      await waitFor(() => expect(turnstile.reset).toHaveBeenCalledWith('widget-1'))
    },
  )

  it('sends the reader back to the list when the member no longer takes messages', async () => {
    await mount(async () => ({ ok: false, reason: 'recipient' }))
    fireEvent.change(screen.getByLabelText(t.to), { target: { value: '7' } })
    fill(complete)
    fireEvent.click(screen.getByRole('button', { name: t.send }))
    await screen.findByText(t.recipientGone)
    expect(document.activeElement).toBe(screen.getByLabelText(t.to))
  })

  it('waits for Turnstile before sending, and says when it cannot load', async () => {
    turnstile.render.mockImplementation(() => 'widget-1')
    const send = vi.fn(ok)
    await mount(send)
    fill(complete)
    fireEvent.click(screen.getByRole('button', { name: t.send }))
    expect(await screen.findByText(t.verifyPending)).toBeTruthy()
    expect(send).not.toHaveBeenCalled()
    expect(screen.getByRole('group', { name: t.verify })).toBeTruthy()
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
    expect(checkContact({ ...ok, email: 'a@b.c,d@e.f' })).toEqual({ email: 'email' })
    expect(checkContact({ ...ok, email: '<a@b.c>' })).toEqual({ email: 'email' })
    expect(checkContact({ ...ok, subject: 'x'.repeat(201), message: 'x'.repeat(5001) })).toEqual({
      subject: 'long',
      message: 'long',
    })
  })
})
