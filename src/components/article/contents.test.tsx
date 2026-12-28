import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ar } from '@/i18n/site'
import { contentsIds, contentsOf, nestHeadings } from '@/lib/body/contents'
import type { Heading } from '@/lib/body/outline'

import { Contents, currentSection } from './Contents'
import { readProgress } from './ReadingProgress'

const h = (id: string, level: 2 | 3 | 4): Heading => ({ id, level, text: id })

describe('nestHeadings', () => {
  it('puts each heading under the nearest higher one before it', () => {
    const tree = nestHeadings([h('a', 2), h('a1', 3), h('a1x', 4), h('a2', 3), h('b', 2)])
    expect(tree.map((e) => e.id)).toEqual(['a', 'b'])
    expect(tree[0].children.map((e) => e.id)).toEqual(['a1', 'a2'])
    expect(tree[0].children[0].children.map((e) => e.id)).toEqual(['a1x'])
  })

  it('keeps a text that opens on a lower level at the top', () => {
    const tree = nestHeadings([h('x', 3), h('a', 2), h('a1', 4)])
    expect(tree.map((e) => e.id)).toEqual(['x', 'a'])
    expect(tree[1].children.map((e) => e.id)).toEqual(['a1'])
  })
})

describe('contentsOf', () => {
  const apparatus = [
    { id: 'footnotes', text: 'الهوامش', present: true },
    { id: 'references', text: 'المراجع', present: false },
  ]

  it('lists the sections, then the apparatus the article has', () => {
    const entries = contentsOf([h('a', 2), h('a1', 3), h('b', 2)], apparatus)
    expect(contentsIds(entries)).toEqual(['a', 'a1', 'b', 'footnotes'])
  })

  it('is empty for a text with fewer than two sections', () => {
    expect(contentsOf([h('a', 2)], apparatus)).toEqual([])
    expect(contentsOf([], apparatus)).toEqual([])
  })
})

describe('currentSection', () => {
  const tops = (...values: number[]) => values.map((top, i) => ({ id: `s${i}`, top }))

  it('is none before the first heading reaches the reading line', () => {
    expect(currentSection(tops(400, 900), 800, false)).toBeNull()
  })

  it('is the last heading past the line, a quarter down the window', () => {
    expect(currentSection(tops(-300, 150, 900), 800, false)).toBe('s1')
    expect(currentSection(tops(-900, -300, 600), 800, false)).toBe('s1')
  })

  it('is the last section once the page can scroll no further', () => {
    expect(currentSection(tops(-900, -300, 600), 800, true)).toBe('s2')
  })
})

describe('readProgress', () => {
  it('runs from the text top at the window top to its end at the window bottom', () => {
    expect(readProgress(200, 3000, 1000)).toBe(0)
    expect(readProgress(-1000, 3000, 1000)).toBe(0.5)
    expect(readProgress(-2500, 3000, 1000)).toBe(1)
  })

  it('is none for a text that fits the window', () => {
    expect(readProgress(0, 800, 1000)).toBeNull()
  })
})

describe('Contents', () => {
  it('is a labelled disclosure of nested links, closed until script opens it', () => {
    const html = renderToStaticMarkup(
      <Contents entries={contentsOf([h('a', 2), h('a1', 3), h('b', 2)], [])} />,
    )
    expect(html).toContain('<nav class="mk-toc" aria-labelledby="contents-title">')
    expect(html).toContain(`<span id="contents-title">${ar.article.contents}</span>`)
    expect(html).not.toContain('<details open')
    expect(html).toMatch(/<a href="#a">a<\/a><ol><li><a href="#a1">a1<\/a>/)
    expect(html).not.toContain('aria-current')
  })
})
