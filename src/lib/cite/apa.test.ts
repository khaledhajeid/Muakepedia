import { plugins } from '@citation-js/core'
import { describe, expect, it } from 'vitest'

import type { CslItem } from '@/lib/csl'

import {
  arabicStyle,
  formatBibliography,
  formatCitation,
  formatReference,
  isArabicSource,
} from './apa'

const book: CslItem = {
  id: 'sina',
  type: 'book',
  title: 'القانون في الطب',
  language: 'ar',
  author: [{ family: 'ابن سينا' }],
  issued: { 'date-parts': [[1999]] },
  publisher: 'دار الكتب العلمية',
  edition: '2',
}
const article: CslItem = {
  id: 'khatib',
  type: 'article-journal',
  title: 'أثر الحرارة في النبات',
  language: 'ar',
  author: [
    { family: 'الخطيب', given: 'محمد' },
    { family: 'السيد', given: 'علي أحمد' },
    { family: 'حسن', given: 'سارة' },
  ],
  issued: { 'date-parts': [[2020]] },
  'container-title': 'مجلة العلوم',
  volume: '12',
  issue: '3',
  page: '45-67',
  DOI: '10.1234/abc',
}
const darwin: CslItem = {
  id: 'darwin',
  type: 'article-journal',
  title: 'On the tendency of species to form varieties',
  language: 'en',
  author: [
    { family: 'Darwin', given: 'Charles' },
    { family: 'Wallace', given: 'Alfred R.' },
  ],
  issued: { 'date-parts': [[1858]] },
  'container-title': 'Journal of the Proceedings of the Linnean Society',
  volume: '3',
  page: '45-62',
}
const webpage: CslItem = {
  id: 'who',
  type: 'webpage',
  title: 'الاحتباس الحراري',
  language: 'ar',
  author: [{ literal: 'منظمة الصحة العالمية' }],
  issued: { 'date-parts': [[2023, 5, 4]] },
  accessed: { 'date-parts': [[2026, 11, 2]] },
  URL: 'https://www.who.int/ar/x',
  custom: { 'archived-url': 'https://web.archive.org/web/2026/https://www.who.int/ar/x' },
}

describe('APA 7 for Arabic sources', () => {
  it('uses Arabic punctuation, «و» joined to the last name and full given names', () => {
    expect(formatReference(article).text).toBe(
      'الخطيب، محمد، السيد، علي أحمد، وحسن، سارة. (2020). أثر الحرارة في النبات. مجلة العلوم، 12(3)، 45–67. https://doi.org/10.1234/abc',
    )
  })

  it('writes the edition as «ط.» and an undated source as «د.ت»', () => {
    expect(formatReference(book).text).toBe(
      'ابن سينا. (1999). القانون في الطب (ط. 2). دار الكتب العلمية.',
    )
    const { issued: _, ...undated } = book
    expect(formatReference(undated).text).toContain('(د.ت)')
  })

  it('gives web pages their day, month and access date, and their archived copy', () => {
    const entry = formatReference(webpage)
    expect(entry.text).toBe(
      'منظمة الصحة العالمية. (2023، 4 مايو). الاحتباس الحراري. اطُّلع عليه في 2 نوفمبر 2026، من https://www.who.int/ar/x',
    )
    expect(entry.dir).toBe('rtl')
    expect(entry.archivedUrl).toBe(webpage.custom!['archived-url'])
  })

  it('says the original is dead only when the check found it so', () => {
    expect(formatReference(webpage).originalDead).toBeUndefined()
    const dead = { ...webpage, custom: { ...webpage.custom, 'url-status': 'dead' as const } }
    expect(formatReference(dead).originalDead).toBe(true)
  })

  it('names editors «محرر»', () => {
    const chapter: CslItem = {
      id: 'ch',
      type: 'chapter',
      title: 'الفلك عند العرب',
      language: 'ar',
      author: [{ family: 'نلينو', given: 'كرلو' }],
      editor: [{ family: 'بدوي', given: 'عبد الرحمن' }],
      'container-title': 'تاريخ العلوم',
      issued: { 'date-parts': [[1960]] },
      page: '10-20',
      publisher: 'دار المعارف',
    }
    expect(formatReference(chapter).text).toBe(
      'نلينو، كرلو. (1960). الفلك عند العرب. في عبد الرحمن بدوي (محرر)، تاريخ العلوم (ص 10–20). دار المعارف.',
    )
  })
})

describe('APA 7 for other sources', () => {
  it('follows the published style, with initials and an ampersand', () => {
    const entry = formatReference(darwin)
    expect(entry.text).toBe(
      'Darwin, C., & Wallace, A. R. (1858). On the tendency of species to form varieties. Journal of the Proceedings of the Linnean Society, 3, 45–62.',
    )
    expect(entry.dir).toBe('ltr')
    expect(entry.html).toContain('<i>Journal of the Proceedings of the Linnean Society</i>')
  })

  it('shows the access date of a dated web page', () => {
    const page: CslItem = {
      id: 'nasa',
      type: 'webpage',
      title: 'Climate change',
      author: [{ literal: 'NASA' }],
      issued: { 'date-parts': [[2024]] },
      accessed: { 'date-parts': [[2026, 11, 2]] },
      URL: 'https://science.nasa.gov/climate-change/',
    }
    expect(formatReference(page).text).toBe(
      'NASA. (2024). Climate change. Retrieved November 2, 2026, from https://science.nasa.gov/climate-change/',
    )
  })

  it('escapes the data in HTML and links DOIs', () => {
    const entry = formatReference({ ...darwin, title: '<script>alert(1)</script>', DOI: '10.1/x' })
    expect(entry.html).not.toContain('<script>')
    expect(entry.html).toContain('&#60;script&#62;')
    expect(entry.html).toContain('<a href="https://doi.org/10.1/x">')
  })

  it('keeps a quote in a DOI or URL inside the link', () => {
    for (const item of [
      { ...darwin, DOI: '10.1234/x"onmouseover="alert(1)' },
      { ...darwin, URL: 'https://a.example/"onmouseover="alert(2)' },
    ]) {
      const { html } = formatReference(item)
      expect(html).not.toMatch(/"\s*onmouseover=/)
      expect(html).toMatch(/href="[^"]*%22onmouseover=%22alert/)
    }
  })
})

describe('formatBibliography', () => {
  it('lists Arabic sources first, then the others, each sorted', () => {
    const ids = formatBibliography([darwin, article, webpage, book]).map((e) => e.id)
    expect(ids).toEqual(['sina', 'khatib', 'who', 'darwin'])
  })
})

describe('formatCitation', () => {
  it('cites by author and year, with a page and «وآخرون»', () => {
    const all = [article, darwin, book]
    expect(formatCitation(all, 'khatib', '50')).toBe('(الخطيب وآخرون، 2020، ص 50)')
    expect(formatCitation(all, 'sina')).toBe('(ابن سينا، 1999)')
    expect(formatCitation(all, 'darwin')).toBe('(Darwin & Wallace, 1858)')
    expect(formatCitation(all, 'missing')).toBeNull()
  })

  it('joins two Arabic authors with «و» and tells same-year works apart', () => {
    const one: CslItem = {
      id: 'a',
      type: 'book',
      title: 'أ',
      language: 'ar',
      author: [{ family: 'الخطيب' }, { family: 'السيد' }],
      issued: { 'date-parts': [[2021]] },
    }
    const two: CslItem = { ...one, id: 'b', title: 'ب' }
    expect(formatCitation([one, two], 'a')).toBe('(الخطيب والسيد، 2021أ)')
    expect(formatBibliography([one, two]).map((e) => e.text)).toEqual([
      'الخطيب، والسيد. (2021أ). أ.',
      'الخطيب، والسيد. (2021ب). ب.',
    ])
  })

  it('leaves DOIs and addresses alone when lettering same-year works', () => {
    const web: CslItem = {
      id: 'w',
      type: 'report',
      title: 'تقرير',
      language: 'ar',
      author: [{ family: 'الخطيب' }],
      issued: { 'date-parts': [[2021]] },
      URL: 'https://example.org/report-2021a.pdf',
      DOI: '10.5555/x.2019b',
    }
    const { html, text } = formatReference(web)
    expect(text).toContain('https://doi.org/10.5555/x.2019b')
    expect(html).toContain('href="https://doi.org/10.5555/x.2019b"')
    expect(html).toContain('>https://doi.org/10.5555/x.2019b</a>')
    expect(text).not.toMatch(/2019ب|2021أ\.pdf/)
  })
})

describe('isArabicSource', () => {
  it('goes by the language, else the title', () => {
    expect(isArabicSource({ language: 'ar', title: 'Kitab' })).toBe(true)
    expect(isArabicSource({ language: 'fa-IR', title: 'x' })).toBe(true)
    expect(isArabicSource({ language: 'en', title: 'كتاب' })).toBe(false)
    expect(isArabicSource({ title: 'كتاب الحيوان' })).toBe(true)
    expect(isArabicSource({ title: 'Origin of Species' })).toBe(false)
  })
})

describe('arabicStyle', () => {
  it('fails loudly when the bundled APA style no longer has what it adapts', () => {
    const apa = plugins.config.get('@csl').styles.get('apa')
    expect(() => arabicStyle(apa)).not.toThrow()
    expect(() => arabicStyle(apa.replace('</info>', ''))).toThrow(/patch target/)
  })
})
