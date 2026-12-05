import { describe, expect, it } from 'vitest'

import { bodyMediaIds } from './bodyMedia'
import { citedReferenceIds } from './citations'
import { mediaIds } from './galleries'

const block = (fields: object) => ({ type: 'block', fields })
const p = (...children: object[]) => ({ type: 'paragraph', children })
const text = (...children: object[]) => ({ root: { type: 'root', children: [p(...children)] } })
const cite = (reference: number) => ({
  type: 'inlineBlock',
  fields: { blockType: 'citation', reference },
})

describe('bodyMediaIds', () => {
  it('lists figure and gallery images in reading order, without repeats', () => {
    const body = {
      root: {
        type: 'root',
        children: [
          block({ blockType: 'figure', media: 4 }),
          block({ blockType: 'gallery', images: [7, { id: 4 }, 8] }),
          block({ blockType: 'video', url: 'https://youtu.be/dQw4w9WgXcQ' }),
          block({ blockType: 'figure', media: { id: 9 } }),
        ],
      },
    }
    expect(bodyMediaIds(body)).toEqual([4, 7, 8, 9])
    expect(bodyMediaIds(null)).toEqual([])
  })

  it('reads media ids stored bare or populated', () => {
    expect(mediaIds([1, { id: 2 }, null, ''])).toEqual([1, 2])
    expect(mediaIds('x')).toEqual([])
  })
})

describe('citations inside the new blocks', () => {
  it('counts citations in callouts, gallery and video captions', () => {
    const body = {
      root: {
        type: 'root',
        children: [
          block({ blockType: 'callout', kind: 'note', body: text(cite(3)) }),
          block({ blockType: 'gallery', images: [1, 2], caption: text(cite(5)) }),
          block({ blockType: 'video', caption: text(cite(3), cite(6)) }),
        ],
      },
    }
    expect(citedReferenceIds(body)).toEqual([3, 5, 6])
  })
})
