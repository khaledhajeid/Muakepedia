import { describe, expect, it } from 'vitest'

import {
  ARABIC_LETTERS,
  compareTitles,
  groupByLetter,
  letterAnchor,
  letterOf,
  OTHER,
  sortKey,
} from './alphabet'

describe('sortKey', () => {
  it('sets the definite article aside', () => {
    expect(sortKey('الخلية')).toBe('خلية')
    expect(sortKey('الكيمياء العضوية')).toBe('كيمياء العضوية')
  })

  it('keeps an alif that carries a hamza, and short words', () => {
    expect(sortKey('ألياف بصرية')).toBe('ألياف بصرية')
    expect(sortKey('إلكترون')).toBe('إلكترون')
    expect(sortKey('الم')).toBe('الم')
  })

  it('drops marks, tatweel and opening punctuation', () => {
    expect(sortKey('«الذَّرّة»')).toBe('ذرة»')
    expect(sortKey('  (جـبر)')).toBe('جبر)')
  })
})

describe('letterOf', () => {
  it('files a title under its first letter after the article', () => {
    expect(letterOf('الخلية')).toBe('خ')
    expect(letterOf('بروتين')).toBe('ب')
    expect(letterOf('اللغة')).toBe('ل')
  })

  it('files variant forms under their base letter', () => {
    expect(letterOf('أحياء')).toBe('ا')
    expect(letterOf('إحصاء')).toBe('ا')
    expect(letterOf('آلة')).toBe('ا')
    expect(letterOf('ىاء')).toBe('ي')
    expect(letterOf('کربون')).toBe('ك')
  })

  it('sends titles with no Arabic letter to the other group', () => {
    expect(letterOf('DNA')).toBe(OTHER)
    expect(letterOf('3D')).toBe(OTHER)
    expect(letterOf('٣ أبعاد')).toBe(OTHER)
  })
})

describe('compareTitles', () => {
  it('orders by the alphabet with the article set aside', () => {
    const titles = ['الخلية', 'بروتين', 'الأحياء', 'جبر', 'ثدييات']
    expect([...titles].sort(compareTitles)).toEqual([
      'الأحياء',
      'بروتين',
      'ثدييات',
      'جبر',
      'الخلية',
    ])
  })

  it('treats hamza forms of alif alike', () => {
    // إ sorts after أ by code point; the letters after it decide.
    expect(compareTitles('إحصاء', 'أحياء')).toBeLessThan(0)
  })
})

describe('groupByLetter', () => {
  it('groups in alphabet order, the other group last, empty letters left out', () => {
    const groups = groupByLetter(
      [{ title: 'DNA' }, { title: 'الخلية' }, { title: 'خوارزمية' }, { title: 'الأحياء' }].map(
        (e, i) => ({ ...e, id: i }),
      ),
    )
    expect(groups.map((g) => g.letter)).toEqual(['ا', 'خ', OTHER])
    expect(groups[1].entries.map((e) => e.title)).toEqual(['الخلية', 'خوارزمية'])
  })

  it('has every letter once, in order', () => {
    expect(ARABIC_LETTERS).toHaveLength(28)
    expect(new Set(ARABIC_LETTERS).size).toBe(28)
  })
})

describe('letterAnchor', () => {
  it('names each group', () => {
    expect(letterAnchor('ب')).toBe('حرف-ب')
    expect(letterAnchor(OTHER)).toBe('حرف-أخرى')
  })
})
