import { describe, expect, it } from 'vitest'

import { collectCitations } from './citations'
import { collectFigures, figureMediaIds } from './figures'

const figure = (id: string, media: unknown, caption?: unknown) => ({
  type: 'block',
  fields: { id, blockType: 'figure', media, caption },
})
const p = (...children: object[]) => ({ type: 'paragraph', children })

const body = {
  root: {
    type: 'root',
    children: [
      p({ type: 'text', text: 'مقدمة' }),
      figure('a', 4),
      { type: 'block', fields: { id: 'x', blockType: 'other' } },
      figure(
        'b',
        { id: 9, url: '/x.webp' },
        {
          root: {
            type: 'root',
            children: [
              p({ type: 'inlineBlock', fields: { id: 'c', blockType: 'citation', reference: 3 } }),
            ],
          },
        },
      ),
      figure('c', 4),
      figure('d', null),
    ],
  },
}

describe('figures', () => {
  it('numbers figures by position', () => {
    expect(collectFigures(body).map((f) => [f.id, f.number])).toEqual([
      ['a', 1],
      ['b', 2],
      ['c', 3],
      ['d', 4],
    ])
    expect(collectFigures(null)).toEqual([])
  })

  it('lists the images figures show once, populated or not', () => {
    expect(figureMediaIds(body)).toEqual([4, 9])
  })

  it('finds citations inside captions', () => {
    expect(collectCitations(body).map((c) => c.reference)).toEqual([3])
  })
})
