import { describe, expect, it } from 'vitest'

import { cliticStem, fold, foldQuery, stemsOf } from './fold'

describe('fold', () => {
  it('meets the spellings readers type interchangeably', () => {
    expect(fold('مستشفى')).toBe(fold('مستشفي'))
    expect(fold('مكتبة')).toBe(fold('مكتبه'))
    expect(fold('أحمد إبراهيم آدم')).toBe('احمد ابراهيم ادم')
    expect(fold('الخليّةُ')).toBe(fold('الخلية'))
    expect(fold('كيمـــياء')).toBe(fold('كيمياء'))
  })

  it('folds Persian letters and hamza seats', () => {
    expect(fold('کتاب')).toBe(fold('كتاب'))
    expect(fold('الخلیة')).toBe(fold('الخلية'))
    expect(fold('مسؤول')).toBe('مسوول')
    expect(fold('بيئة')).toBe('بييه')
  })

  it('writes every digit as a Latin digit', () => {
    expect(fold('عام ٢٠٢٤')).toBe('عام 2024')
    expect(fold('۱۹۹۰')).toBe('1990')
  })

  it('lower-cases Latin and collapses spaces', () => {
    expect(fold('  Cell   Biology ')).toBe('cell biology')
  })

  it('trims long queries', () => {
    expect(foldQuery('ا'.repeat(500))).toHaveLength(200)
  })
})

describe('cliticStem', () => {
  it('finds the definite word behind a proclitic', () => {
    expect(cliticStem('والكيمياء')).toBe('الكيمياء')
    expect(cliticStem('بالفيزياء')).toBe('الفيزياء')
    expect(cliticStem('للخليه')).toBe('الخليه')
    expect(cliticStem('فبالعلم')).toBe('العلم')
    expect(cliticStem('كالبحر')).toBe('البحر')
  })

  it('leaves words without one, and short remainders, alone', () => {
    expect(cliticStem('الخليه')).toBeNull()
    expect(cliticStem('اللغه')).toBeNull()
    expect(cliticStem('فكره')).toBeNull()
    expect(cliticStem('وراثه')).toBeNull()
    expect(cliticStem('بالغ')).toBeNull()
    expect(cliticStem('والده')).toBeNull()
  })
})

describe('stemsOf', () => {
  it('lists each stem once', () => {
    expect(stemsOf('دراسه والكيمياء والفيزياء، والكيمياء')).toBe('الكيمياء الفيزياء')
    expect(stemsOf('الخليه الحيه')).toBe('')
  })
})
