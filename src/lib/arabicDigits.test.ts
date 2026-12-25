import { describe, expect, it } from 'vitest'

import { arabicDigits } from './arabicDigits'

describe('arabicDigits', () => {
  it('sets the digits of Arabic text as Arabic-Indic, with the Arabic decimal point', () => {
    expect(arabicDigits('منهجية التصنيف، الإصدار 0.1، الفصل 6.')).toBe(
      'منهجية التصنيف، الإصدار ٠٫١، الفصل ٦.',
    )
  })

  it('leaves text with Latin letters as written', () => {
    expect(arabicDigits('Smith, J. (2020). Cells, 3.2')).toBe('Smith, J. (2020). Cells, 3.2')
    expect(arabicDigits('انظر ISO 690')).toBe('انظر ISO 690')
  })
})
