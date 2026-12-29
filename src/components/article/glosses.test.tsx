// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ar } from '@/i18n/site'

import { glossCopy, Glosses, glossTarget, leafTop } from './Glosses'

const t = ar.article.gloss

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('glossTarget', () => {
  it('reads references and notes from the marker address, nothing else', () => {
    expect(glossTarget('#ref-12')).toEqual({ kind: 'reference', id: 'ref-12' })
    expect(glossTarget('#fn-3')).toEqual({ kind: 'note', id: 'fn-3', n: 3 })
    expect(glossTarget('#fnref-3')).toBeNull()
    expect(glossTarget('#figure-1')).toBeNull()
    expect(glossTarget('https://example.org/#ref-1')).toBeNull()
  })
})

describe('leafTop', () => {
  const column = { top: 100 }
  it('hangs the leaf under the marker line', () => {
    expect(leafTop({ top: 300, bottom: 320 }, column, 150, 800)).toBe(226)
  })
  it('lifts it above the line when only there is room', () => {
    expect(leafTop({ top: 700, bottom: 720 }, column, 150, 800)).toBe(700 - 100 - 6 - 150)
  })
  it('keeps it below when there is room on neither side', () => {
    expect(leafTop({ top: 100, bottom: 120 }, column, 900, 800)).toBe(26)
  })
})

describe('glossCopy', () => {
  it('copies an entry without ids or back-links', () => {
    const li = document.createElement('li')
    li.id = 'fn-1'
    li.innerHTML =
      'نص <a class="mk-cite" id="cite-1-2" href="#ref-1">(أ، 2020)</a> <span class="mk-backlinks"><a href="#fnref-1">↑</a></span>'
    const nodes = glossCopy(li)
    const box = document.createElement('div')
    box.append(...nodes)
    expect(box.innerHTML).toBe('نص <a class="mk-cite" href="#ref-1">(أ، 2020)</a> ')
    // The page's own entry is untouched.
    expect(li.querySelector('#cite-1-2')).not.toBeNull()
  })
})

function Page() {
  return (
    <div className="mk-article__text">
      <p>
        نص{' '}
        <a className="mk-cite" href="#ref-1">
          (الخطيب، 2020)
        </a>
        <sup className="mk-fn-ref">
          <a href="#fn-1" id="fnref-1">
            [1]
          </a>
        </sup>
      </p>
      <ol>
        <li id="fn-1">
          ملاحظة الهامش
          <span className="mk-backlinks">
            <a href="#fnref-1">↑</a>
          </span>
        </li>
      </ol>
      <ul>
        <li id="ref-1" dir="rtl">
          <span className="mk-ref__entry">
            الخطيب. (2020). <i>كتاب</i>.
          </span>
        </li>
      </ul>
      <Glosses />
    </div>
  )
}

const leaf = () => screen.getByRole('dialog', { hidden: true })

describe('Glosses', () => {
  it('opens the reference on a click, with its copy and the way to the list', () => {
    render(<Page />)
    const marker = screen.getByText('(الخطيب، 2020)')
    expect(leaf().hidden).toBe(true)
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })
    act(() => {
      marker.dispatchEvent(click)
    })
    expect(click.defaultPrevented).toBe(true)
    expect(leaf().hidden).toBe(false)
    expect(leaf().textContent).toContain(t.reference)
    expect(leaf().querySelector('.mk-gloss__body')?.innerHTML).toContain('<i>كتاب</i>')
    expect(leaf().querySelector('.mk-gloss__body')?.getAttribute('dir')).toBe('rtl')
    expect(screen.getByText(t.toReferences).getAttribute('href')).toBe('#ref-1')
    expect(screen.getByRole('button', { name: t.copy })).toBeTruthy()
    expect(marker.getAttribute('aria-expanded')).toBe('true')
    expect(marker.getAttribute('aria-controls')).toBe(leaf().id)
    // A second click on the marker closes it.
    fireEvent.click(marker)
    expect(leaf().hidden).toBe(true)
    expect(marker.getAttribute('aria-expanded')).toBe('false')
  })

  it('copies the reference as text and HTML', async () => {
    const write = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal(
      'ClipboardItem',
      class {
        constructor(public items: Record<string, Blob>) {}
      },
    )
    vi.stubGlobal('navigator', { ...navigator, clipboard: { write } })
    render(<Page />)
    fireEvent.click(screen.getByText('(الخطيب، 2020)'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: t.copy }))
    })
    expect(write).toHaveBeenCalledOnce()
    const item = write.mock.calls[0][0][0] as { items: Record<string, Blob> }
    expect(await item.items['text/plain'].text()).toBe('الخطيب. (2020). كتاب.')
    expect(await item.items['text/html'].text()).toContain('<i>كتاب</i>')
    expect(screen.getAllByText(ar.articleActions.copied).length).toBeGreaterThan(0)
  })

  it('opens a note from the keyboard with focus inside; Escape returns it to the call', () => {
    render(<Page />)
    const call = screen.getByText('[1]')
    call.focus()
    fireEvent.click(call, { detail: 0 })
    expect(leaf().hidden).toBe(false)
    expect(leaf().textContent).toContain(t.note(1))
    expect(leaf().textContent).toContain('ملاحظة الهامش')
    // The copy carries neither the back-link nor the entry's id.
    expect(leaf().querySelector('.mk-backlinks')).toBeNull()
    expect(leaf().querySelectorAll('#fn-1')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: t.copy })).toBeNull()
    expect(document.activeElement).toBe(leaf())
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(leaf().hidden).toBe(true)
    expect(document.activeElement).toBe(call)
  })

  it('is a new element after each closing, so no screen reader keeps the last one', () => {
    render(<Page />)
    fireEvent.click(screen.getByText('(الخطيب، 2020)'), { detail: 0 })
    const first = leaf()
    fireEvent.keyDown(document, { key: 'Escape' })
    // Made on closing: it is there before it opens and takes the focus.
    const next = leaf()
    expect(next).not.toBe(first)
    fireEvent.click(screen.getByText('[1]'), { detail: 0 })
    expect(leaf()).toBe(next)
    expect(document.activeElement).toBe(leaf())
    expect(leaf().textContent).toContain('ملاحظة الهامش')
  })

  it('opens on a resting mouse pointer and closes when it leaves', () => {
    vi.useFakeTimers()
    render(<Page />)
    const marker = screen.getByText('(الخطيب، 2020)')
    fireEvent.pointerOver(marker, { pointerType: 'mouse' })
    expect(leaf().hidden).toBe(true)
    act(() => vi.advanceTimersByTime(300))
    expect(leaf().hidden).toBe(false)
    fireEvent.pointerOut(marker, { pointerType: 'mouse' })
    act(() => vi.advanceTimersByTime(250))
    expect(leaf().hidden).toBe(true)
  })

  it('closes on a press elsewhere on the page', () => {
    render(<Page />)
    fireEvent.click(screen.getByText('(الخطيب، 2020)'))
    expect(leaf().hidden).toBe(false)
    fireEvent.pointerDown(document.body)
    expect(leaf().hidden).toBe(true)
  })

  it('leaves modified clicks to the browser', () => {
    render(<Page />)
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })
    act(() => {
      screen.getByText('(الخطيب، 2020)').dispatchEvent(click)
    })
    expect(click.defaultPrevented).toBe(false)
    expect(leaf().hidden).toBe(true)
  })
})
