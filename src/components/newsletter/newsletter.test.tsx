// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ar } from '@/i18n/site'
import type { SubscribeNewsletter } from '@/lib/newsletter'

import { NewsletterForm } from './NewsletterForm'

const t = ar.newsletter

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
})

const mount = async (send: SubscribeNewsletter) => {
  render(<NewsletterForm send={send} siteKey="site-key" hint />)
  await act(async () => {
    fireEvent.focus(screen.getByLabelText(t.email))
  })
}

const submit = async (email: string) => {
  fireEvent.change(screen.getByLabelText(t.email), { target: { value: email } })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: t.send }))
  })
}

describe('NewsletterForm', () => {
  it('loads Turnstile only once the reader starts', async () => {
    render(<NewsletterForm send={vi.fn()} siteKey="site-key" />)
    expect(turnstile.render).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.focus(screen.getByLabelText(t.email))
    })
    expect(turnstile.render).toHaveBeenCalledOnce()
  })

  it('names a bad address on the field and sends nothing', async () => {
    const send = vi.fn<SubscribeNewsletter>()
    await mount(send)
    await submit('reader@example')
    const field = screen.getByLabelText(t.email)
    expect(field.getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByText(t.invalidEmail)).toBeTruthy()
    expect(send).not.toHaveBeenCalled()
  })

  it('sends the trimmed address with the token, then says to check the inbox', async () => {
    const send = vi.fn<SubscribeNewsletter>(async () => ({ ok: true }))
    await mount(send)
    await submit('  reader@example.com ')
    expect(send).toHaveBeenCalledWith({ email: 'reader@example.com', token: 'token-1' })
    // The message takes the focus the form had.
    await waitFor(() => expect(document.activeElement?.textContent).toBe(t.sent))
  })

  it('names a refusal and asks Turnstile for a fresh token', async () => {
    const send = vi.fn<SubscribeNewsletter>(async () => ({ ok: false, reason: 'limited' }))
    await mount(send)
    await submit('reader@example.com')
    expect(screen.getByText(t.limited)).toBeTruthy()
    expect(turnstile.reset).toHaveBeenCalledWith('widget-1')
  })
})
