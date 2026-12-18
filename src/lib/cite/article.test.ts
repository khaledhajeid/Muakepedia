import { describe, expect, it } from 'vitest'

import { articleCitations, versionDate } from './article'

const base = {
  code: 'MAA-000039',
  version: '1.2',
  // 4 May in Riyadh, though still 3 May in UTC.
  date: '2026-05-03T22:30:00Z',
  titleAr: 'التمثيل  الضوئي',
  authors: ['أحمد الخطيب', 'سارة يوسف'],
}
const URL_V = 'http://localhost:3000/a/MAA-000039/v/1.2'

describe('articleCitations', () => {
  const { url, formats } = articleCitations(base)

  it('cites the fixed address of the version', () => {
    expect(url).toBe(URL_V)
    for (const f of Object.values(formats)) expect(f.text).toContain(URL_V)
  })

  it('gives APA 7 in the house style, Arabic adaptation', () => {
    expect(formats.apa.text).toBe(
      `أحمد الخطيب وسارة يوسف. (2026). التمثيل الضوئي. في موسوعة مُواكب عربي العلمية (إصدار 1.2). مُواكب عربي. ${URL_V}`,
    )
    expect(formats.apa.html).toContain('<i>موسوعة مُواكب عربي العلمية</i>')
  })

  it('gives Chicago and MLA with Arabic punctuation and the Riyadh date', () => {
    expect(formats.chicago.text).toBe(
      `أحمد الخطيب وسارة يوسف. «التمثيل الضوئي». في موسوعة مُواكب عربي العلمية، الإصدار 1.2. مُواكب عربي، 4 مايو 2026. ${URL_V}.`,
    )
    expect(formats.mla.text).toBe(
      `أحمد الخطيب وسارة يوسف. «التمثيل الضوئي». موسوعة مُواكب عربي العلمية، الإصدار 1.2، مُواكب عربي، 4 مايو 2026، ${URL_V}.`,
    )
    expect(formats.mla.html).toContain(`<a href="${URL_V}">`)
  })

  it('shortens three or more authors to «وآخرون» in MLA only', () => {
    const three = articleCitations({ ...base, authors: ['أ', 'ب', 'ج'] }).formats
    expect(three.mla.text.startsWith('أ وآخرون. ')).toBe(true)
    expect(three.chicago.text.startsWith('أ، ب وج. ')).toBe(true)
  })

  it('writes BibTeX with each name whole and special characters escaped', () => {
    const bib = articleCitations({ ...base, titleAr: 'الطاقة 100% & {أكثر}' }).formats.bibtex.text
    expect(bib).toContain('@misc{MAA-000039-v1.2,')
    expect(bib).toContain('author = {{أحمد الخطيب} and {سارة يوسف}},')
    expect(bib).toContain('title = {الطاقة 100\\% \\& \\{أكثر\\}},')
    const slash = articleCitations({ ...base, titleAr: 'a\\b~c^d' }).formats.bibtex.text
    expect(slash).toContain('title = {a\\textbackslash{}b\\textasciitilde{}c\\textasciicircum{}d},')
    expect(bib).toContain('month = may,')
    expect(bib).toContain(`url = {${URL_V}},`)
    expect(bib.endsWith('\n}')).toBe(true)
  })

  it('writes RIS as an encyclopedia entry', () => {
    expect(formats.ris.text.split('\n')).toEqual([
      'TY  - ENCYC',
      'AU  - أحمد الخطيب',
      'AU  - سارة يوسف',
      'TI  - التمثيل الضوئي',
      'T2  - موسوعة مُواكب عربي العلمية',
      'PB  - مُواكب عربي',
      'PY  - 2026',
      'DA  - 2026/05/04/',
      'ET  - 1.2',
      'LA  - ar',
      `UR  - ${URL_V}`,
      'ER  -',
    ])
  })

  it('starts with the title when there is no author, and leaves the date out when unknown', () => {
    const { formats: f } = articleCitations({ ...base, authors: [], date: null })
    expect(f.chicago.text.startsWith('«التمثيل الضوئي»')).toBe(true)
    expect(f.mla.text).not.toMatch(/\d{4}،/)
    expect(f.bibtex.text).not.toContain('author')
    expect(f.ris.text).not.toContain('PY  -')
  })

  it('escapes HTML in names and titles', () => {
    // citeproc keeps its own bare rich-text tags (<b>, <i>) and escapes anything else.
    const { formats: f } = articleCitations({
      ...base,
      titleAr: '<img src=x onerror=alert(1)>',
      authors: ['<script>'],
    })
    for (const k of ['apa', 'chicago', 'mla'] as const) {
      expect(f[k].html).not.toMatch(/<img|<script/)
    }
    expect(f.chicago.html).toContain('&lt;img')
  })
})

describe('versionDate', () => {
  it('takes the version’s changelog date, else the first publication', () => {
    const changelog = [
      { version: '1.0', date: '2026-01-01T00:00:00Z' },
      { version: '1.2', date: '2026-05-04T00:00:00Z' },
    ]
    expect(versionDate({ versionNumber: '1.2', publishedAt: 'x', changelog })).toBe(
      '2026-05-04T00:00:00Z',
    )
    expect(versionDate({ versionNumber: '2.0', publishedAt: 'p', changelog })).toBe('p')
    expect(versionDate({})).toBeNull()
  })
})
