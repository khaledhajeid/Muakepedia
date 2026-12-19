import { describe, expect, it } from 'vitest'

import { NO_SYNONYMS, synonymMatcher } from './synonyms'

describe('synonymMatcher', () => {
  const m = synonymMatcher([['حاسوب', 'كمبيوتر', 'Computer'], ['الحمض النووي', 'DNA'], ['وحيد']])

  it('gives the other names of a mentioned term, whatever its article or proclitic', () => {
    expect(m.expand('تاريخ الحاسوب')).toBe('computer · كمبيوتر')
    expect(m.expand('ودور بالكمبيوتر')).toBe('computer · حاسوب')
    expect(m.expand('the computer age')).toBe('حاسوب · كمبيوتر')
  })

  it('matches names of several words as a sequence only', () => {
    expect(m.expand('بنية الحمض النووي')).toBe('dna')
    expect(m.expand('حمض نووي')).toBe('dna')
    expect(m.expand('النووي والحمض')).toBe('')
    expect(m.expand('dna')).toBe('الحمض النووي')
  })

  it('names nothing for a text without terms, or a group of one', () => {
    expect(m.expand('وحيد في البيت')).toBe('')
    expect(m.expand('')).toBe('')
    expect(m.size).toBe(5)
    expect(NO_SYNONYMS.expand('حاسوب')).toBe('')
  })

  it('folds members, so spellings meet', () => {
    const s = synonymMatcher([['مستشفى', 'Hospital']])
    expect(s.expand('المستشفي الجامعي')).toBe('hospital')
  })
})
