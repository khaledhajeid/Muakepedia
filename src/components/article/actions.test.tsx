// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { ar } from '@/i18n/ar'
import type { ArticleCitations } from '@/lib/cite/article'
import { checkSuggestion } from '@/lib/feedback'

import { ActionBar } from './ActionBar'

const t = ar.articleActions

const citations: ArticleCitations = {
  url: 'https://example.org/a/MAA-000001/v/1.2',
  version: '1.2',
  formats: {
    apa: { text: 'APA نص', html: 'APA <i>نص</i>' },
    chicago: { text: 'Chicago نص', html: 'Chicago نص' },
    mla: { text: 'MLA نص', html: 'MLA نص' },
    bibtex: { text: '@misc{MAA-000001-v1.2,\n}' },
    ris: { text: 'TY  - ENCYC\nER  -' },
  },
}

beforeAll(() => {
  // jsdom has <dialog> without the modal methods.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const bar = (props: Partial<Parameters<typeof ActionBar>[0]> = {}) =>
  render(
    <article>
      <div className="mk-article__text">
        <p>نص المقالة الذي يُقتبس منه</p>
      </div>
      <ActionBar
        title="المقالة"
        url="https://example.org/مقالة/س"
        citations={citations}
        article="MAA-000001"
        {...props}
      />
    </article>,
  )

describe('ActionBar', () => {
  it('offers cite and share; suggest only with a way to send it', () => {
    bar()
    expect(screen.getByRole('button', { name: t.cite })).toBeTruthy()
    expect(screen.getByRole('button', { name: t.share })).toBeTruthy()
    expect(screen.queryByRole('button', { name: t.suggest })).toBeNull()
    cleanup()
    bar({ send: async () => {} })
    expect(screen.getByRole('button', { name: t.suggest })).toBeTruthy()
  })

  it('opens the display leaf; a choice applies to the page and is kept', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })),
    )
    bar()
    fireEvent.click(screen.getByRole('button', { name: t.display }))
    const size = within(screen.getByRole('group', { name: t.textSize }))
    const larger = size.getByRole('radio', { name: t.textSizes.larger })
    expect(size.getByRole('radio', { name: t.textSizes.normal })).toHaveProperty('checked', true)
    fireEvent.click(larger)
    expect(document.documentElement.dataset.textSize).toBe('larger')
    expect(larger).toHaveProperty('checked', true)
    const contrast = within(screen.getByRole('group', { name: t.contrast }))
    fireEvent.click(contrast.getByRole('radio', { name: t.contrasts.more }))
    expect(document.documentElement.dataset.contrast).toBe('more')
    expect(localStorage.getItem('contrast')).toBe('more')
    delete document.documentElement.dataset.textSize
    delete document.documentElement.dataset.contrast
    localStorage.clear()
  })

  it('prints through the browser, where the page can be saved as PDF', () => {
    const print = vi.fn()
    vi.stubGlobal('print', print)
    bar()
    fireEvent.click(screen.getByRole('button', { name: `${t.print} PDF` }))
    expect(print).toHaveBeenCalledOnce()
  })

  it('has no cite button for an article without a version', () => {
    bar({ citations: undefined })
    expect(screen.queryByRole('button', { name: t.cite })).toBeNull()
  })

  it('opens the cite leaf on APA 7 and switches formats with the arrow keys', () => {
    bar()
    fireEvent.click(screen.getByRole('button', { name: t.cite }))
    const apa = screen.getByRole('tab', { name: 'APA 7' })
    expect(apa.getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tabpanel').innerHTML).toContain('APA <i>نص</i>')
    // The page is RTL: ArrowLeft is the next tab.
    document.documentElement.dir = 'rtl'
    fireEvent.keyDown(apa, { key: 'ArrowLeft' })
    expect(screen.getByRole('tab', { name: 'Chicago' }).getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(apa, { key: 'End' })
    expect(screen.getByRole('tabpanel').querySelector('pre')?.textContent).toBe(
      'TY  - ENCYC\nER  -',
    )
  })

  it('copies the citation and says so', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    bar()
    fireEvent.click(screen.getByRole('button', { name: t.cite }))
    fireEvent.click(screen.getByRole('tab', { name: 'BibTeX' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: t.copy }))
    })
    expect(writeText).toHaveBeenCalledWith('@misc{MAA-000001-v1.2,\n}')
    expect(screen.getByRole('button', { name: t.copied })).toBeTruthy()
  })

  it('shows a failure when the clipboard refuses', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    })
    bar()
    fireEvent.click(screen.getByRole('button', { name: t.cite }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: t.copy }))
    })
    expect(screen.getAllByRole('status').some((s) => s.textContent === t.copyFailed)).toBe(true)
  })

  it('shares with the device sheet, else copies the address', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, share })
    bar()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: t.share }))
    })
    expect(share).toHaveBeenCalledWith({ title: 'المقالة', url: 'https://example.org/مقالة/س' })
    cleanup()

    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, share: undefined, clipboard: { writeText } })
    bar()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: t.share }))
    })
    expect(writeText).toHaveBeenCalledWith('https://example.org/مقالة/س')
    expect(screen.getByRole('button', { name: t.linkCopied })).toBeTruthy()
  })

  it('quotes the passage selected in the text and sends the suggestion', async () => {
    const send = vi.fn().mockResolvedValue(undefined)
    bar({ send })
    const p = document.querySelector('.mk-article__text p')!
    const range = document.createRange()
    range.selectNodeContents(p)
    getSelection()!.removeAllRanges()
    getSelection()!.addRange(range)

    const open = screen.getByRole('button', { name: t.suggest })
    fireEvent.pointerDown(open)
    fireEvent.click(open)
    expect(screen.getByRole('dialog').querySelector('blockquote')?.textContent).toBe(
      'نص المقالة الذي يُقتبس منه',
    )

    // Empty: every required field says so, and nothing is sent.
    fireEvent.click(screen.getByRole('button', { name: t.send }))
    expect(screen.getAllByText(t.required)).toHaveLength(3)
    expect(send).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText(t.name), { target: { value: ' سارة ' } })
    fireEvent.change(screen.getByLabelText(t.email), { target: { value: 'reader@example.com' } })
    fireEvent.change(screen.getByLabelText(t.suggestion), { target: { value: 'تصحيح' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: t.send }))
    })
    expect(send).toHaveBeenCalledWith({
      article: 'MAA-000001',
      version: '1.2',
      name: 'سارة',
      email: 'reader@example.com',
      suggestion: 'تصحيح',
      quote: 'نص المقالة الذي يُقتبس منه',
    })
    await waitFor(() => expect(screen.getByText(t.sent)).toBeTruthy())
  })

  it('does not quote a selection outside the article text', () => {
    bar({ send: async () => {} })
    const range = document.createRange()
    range.selectNodeContents(screen.getByRole('button', { name: t.cite }))
    getSelection()!.removeAllRanges()
    getSelection()!.addRange(range)
    fireEvent.click(screen.getByRole('button', { name: t.suggest }))
    expect(screen.getByRole('dialog').querySelector('blockquote')).toBeNull()
  })

  it('tells the reader when sending failed and keeps what they wrote', async () => {
    bar({ send: vi.fn().mockRejectedValue(new Error('down')) })
    fireEvent.click(screen.getByRole('button', { name: t.suggest }))
    fireEvent.change(screen.getByLabelText(t.name), { target: { value: 'سارة' } })
    fireEvent.change(screen.getByLabelText(t.email), { target: { value: 'r@example.com' } })
    fireEvent.change(screen.getByLabelText(t.suggestion), { target: { value: 'تصحيح' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: t.send }))
    })
    expect(screen.getByText(t.sendFailed)).toBeTruthy()
    expect((screen.getByLabelText(t.suggestion) as HTMLTextAreaElement).value).toBe('تصحيح')
  })
})

describe('checkSuggestion', () => {
  const ok = { name: 'سارة', email: 'r@example.com', suggestion: 'نص', quote: '' }

  it('accepts a complete suggestion', () => {
    expect(checkSuggestion(ok)).toEqual({})
  })

  it('names what is missing, malformed or too long', () => {
    expect(checkSuggestion({ ...ok, name: '  ', email: 'r@x' })).toEqual({
      name: 'required',
      email: 'email',
    })
    expect(
      checkSuggestion({ ...ok, suggestion: 'x'.repeat(5001), quote: 'x'.repeat(1001) }),
    ).toEqual({ suggestion: 'long', quote: 'long' })
  })
})
