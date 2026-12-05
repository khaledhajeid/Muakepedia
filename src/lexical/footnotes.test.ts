import { describe, expect, it } from 'vitest'

import { collectFootnotes, plainText } from './footnotes'

const text = (t: string) => ({ type: 'text', text: t })
const para = (...children: object[]) => ({ type: 'paragraph', children })
const noteValue = (t: string) => ({ root: { type: 'root', children: [para(text(t))] } })
const footnote = (id: string, t: string, blockType = 'footnote') => ({
  type: 'inlineBlock',
  fields: { id, blockType, note: noteValue(t) },
})
const doc = (...children: object[]) => ({ root: { type: 'root', children } })

describe('collectFootnotes', () => {
  it('numbers notes in reading order, through lists and quotes', () => {
    const state = doc(
      para(text('أ'), footnote('x', 'أولى')),
      {
        type: 'list',
        children: [{ type: 'listitem', children: [text('ب'), footnote('y', 'ثانية')] }],
      },
      { type: 'quote', children: [footnote('z', 'ثالثة')] },
    )
    expect(collectFootnotes(state).map(({ id, number }) => [id, number])).toEqual([
      ['x', 1],
      ['y', 2],
      ['z', 3],
    ])
  })

  it('ignores other inline blocks and empty values', () => {
    expect(collectFootnotes(doc(para(footnote('c', 'x', 'citation'))))).toEqual([])
    expect(collectFootnotes(null)).toEqual([])
    expect(collectFootnotes({})).toEqual([])
  })
})

describe('plainText', () => {
  it('joins text and separates paragraphs', () => {
    expect(
      plainText({
        root: { type: 'root', children: [para(text('سطر'), text(' أول')), para(text('ثانٍ'))] },
      }),
    ).toBe('سطر أول ثانٍ')
  })

  it('is empty for blank or missing values', () => {
    expect(plainText(noteValue('   '))).toBe('')
    expect(plainText(undefined)).toBe('')
  })
})
