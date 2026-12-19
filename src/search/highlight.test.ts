import { describe, expect, it } from 'vitest'

import { highlight, queryTerms } from './highlight'

const marked = (text: string, q: string) =>
  highlight(text, queryTerms(q))
    .filter((s) => s.hit)
    .map((s) => s.text)

describe('highlight', () => {
  it('marks the shown word across spellings, diacritics, article and proclitics', () => {
    expect(marked('الخَلِيّة وبالخلية، للخليه', 'خلية')).toEqual(['الخَلِيّة', 'وبالخلية', 'للخليه'])
    expect(marked('مستشفى', 'مستشفي')).toEqual(['مستشفى'])
    expect(marked('عام ٢٠٢٤', '2024')).toEqual(['٢٠٢٤'])
  })

  it('marks a word as it is typed, from three letters', () => {
    expect(marked('الخلية الحية', 'خلي')).toEqual(['الخلية'])
    expect(marked('خلف', 'خل')).toEqual([])
  })

  it('marks Latin words without regard to case', () => {
    expect(marked('Cell membrane', 'cell')).toEqual(['Cell'])
  })

  it('keeps the text whole, in order', () => {
    const text = 'غشاء الخلية: حدّ الخلية.'
    expect(
      highlight(text, queryTerms('الخلية'))
        .map((s) => s.text)
        .join(''),
    ).toBe(text)
  })

  it('marks nothing for one-letter words or no words', () => {
    expect(marked('و الخلية', 'و')).toEqual([])
    expect(highlight('نص', [])).toEqual([{ text: 'نص', hit: false }])
  })
})
