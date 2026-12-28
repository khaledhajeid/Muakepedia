// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ar } from '@/i18n/site'
import type { Suggestion } from '@/search/query'

import { SearchForm } from './SearchForm'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const hits: Suggestion[] = [
  { kind: 'article', code: 'MAA-000001', href: '/مقالة/الخلية', title: 'الخلية', titleEn: 'Cell' },
  {
    kind: 'concept',
    code: 'MAC-000001',
    href: '/t/MAC-000001',
    title: 'خلية جذعية',
    titleEn: null,
  },
]

const fetchMock = vi.fn(async () => Response.json({ hits }))

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  fetchMock.mockClear()
  push.mockClear()
})

const field = () => screen.getByRole('combobox')
const type = async (value: string) => {
  fireEvent.change(field(), { target: { value } })
  await waitFor(() => expect(field().getAttribute('aria-expanded')).toBe('true'))
}

describe('search field suggestions (P3-13)', () => {
  it('is a plain GET field until the reader types', () => {
    render(<SearchForm defaultValue="خلية" />)
    expect((field() as HTMLInputElement).value).toBe('خلية')
    expect(field().getAttribute('name')).toBe('q')
    expect(field().getAttribute('aria-expanded')).toBe('false')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('asks for suggestions from two letters, and lists them with «all results»', async () => {
    render(<SearchForm />)
    fireEvent.change(field(), { target: { value: 'خ' } })
    await new Promise((r) => setTimeout(r, 250))
    expect(fetchMock).not.toHaveBeenCalled()

    await type('خلي')
    expect(fetchMock).toHaveBeenCalledWith(
      `/search/suggest?q=${encodeURIComponent('خلي')}`,
      expect.anything(),
    )
    const options = screen.getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual([
      `الخلية${ar.search.kinds.article}`,
      `خلية جذعية${ar.search.kinds.concept}`,
      ar.search.allResults('خلي'),
    ])
    // The typed word is marked in the titles.
    expect(options[0].querySelector('mark')?.textContent).toBe('الخلية')
    expect(screen.getByText(ar.search.suggestionsCount(2))).toBeTruthy()
  })

  it('moves through the options with the arrows and opens one with Enter', async () => {
    render(<SearchForm />)
    await type('خلي')
    fireEvent.keyDown(field(), { key: 'ArrowDown' })
    fireEvent.keyDown(field(), { key: 'ArrowDown' })
    const second = screen.getAllByRole('option')[1]
    expect(second.getAttribute('aria-selected')).toBe('true')
    expect(field().getAttribute('aria-activedescendant')).toBe(second.id)
    // Up from the first wraps to «all results».
    fireEvent.keyDown(field(), { key: 'ArrowUp' })
    fireEvent.keyDown(field(), { key: 'ArrowUp' })
    expect(screen.getAllByRole('option')[2].getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(field(), { key: 'ArrowDown' })
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(push).toHaveBeenCalledWith('/مقالة/الخلية')
    expect(field().getAttribute('aria-expanded')).toBe('false')
  })

  it('closes with Escape and keeps the words', async () => {
    render(<SearchForm />)
    await type('خلي')
    fireEvent.keyDown(field(), { key: 'Escape' })
    expect(field().getAttribute('aria-expanded')).toBe('false')
    expect((field() as HTMLInputElement).value).toBe('خلي')
  })

  it('shows nothing when the server has nothing or fails', async () => {
    fetchMock.mockImplementationOnce(async () => new Response('no', { status: 503 }))
    render(<SearchForm />)
    fireEvent.change(field(), { target: { value: 'خلي' } })
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 20))
    expect(field().getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryAllByRole('option').filter((o) => !o.closest('[hidden]'))).toHaveLength(0)
  })
})

describe('search field suggestions: addresses', () => {
  it('drops a suggestion whose address is not a path on this site', async () => {
    fetchMock.mockImplementationOnce(async () =>
      Response.json({
        hits: [
          { ...hits[0], href: 'javascript:alert(1)' },
          { ...hits[0], href: '//evil.example/x' },
          hits[1],
        ],
      }),
    )
    render(<SearchForm />)
    await type('خلي')
    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(2)
    expect(options[0].querySelector('a')?.getAttribute('href')).toBe('/t/MAC-000001')
  })
})
