// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { plainText } from '@/lexical/footnotes'

import { arrayBuffer, wordFile } from '../../tests/helpers/wordFile'
import { hasImportMarks } from './marks'
import { articleFromHtml, type ImportedArticle } from './toLexical'
import { markEquations, readWord } from './word'

type N = { type: string; children?: N[]; fields?: Record<string, unknown> } & Record<
  string,
  unknown
>
const nodes = (article: ImportedArticle) => article.body.root.children as N[]
const text = (node: unknown): string => plainText({ root: { type: 'root', children: [node as N] } })

describe('readWord', () => {
  it('turns a document into a title and the editor’s own body', async () => {
    const article = await readWord(
      arrayBuffer(await wordFile({ title: 'البناء الضوئي' })),
      'ملف.docx',
    )
    expect(article.title).toBe('البناء الضوئي')
    const [intro, h1, list, h2, table, equation, image, sources, typed] = nodes(article)

    expect(intro!.type).toBe('paragraph')
    const bold = intro!.children!.find((n) => n.format === 1)
    expect(bold?.text).toBe('غذاءها')
    expect(intro!.children!.find((n) => n.format === 32)?.text).toBe('2')
    const note = intro!.children!.find((n) => n.type === 'inlineBlock')!
    expect(note.fields!.blockType).toBe('footnote')
    expect(plainText(note.fields!.note)).toBe('أي بالبناء الضوئي.')
    const link = intro!.children!.find((n) => n.type === 'link')!
    expect(link.fields!.url).toBe('https://example.org/plants')
    expect(text(link)).toBe('للمزيد')

    expect([h1!.type, h1!.tag, text(h1)]).toEqual(['heading', 'h2', 'مراحل العملية'])
    expect([h2!.tag, text(h2)]).toEqual(['h3', 'المعدلات'])

    expect([list!.type, list!.listType]).toEqual(['list', 'bullet'])
    expect(list!.children).toHaveLength(3)
    expect(list!.children![1]!.children![0]!.type).toBe('list')
    expect(text(list!.children![1])).toBe('الأصباغ')

    expect(table!.fields).toMatchObject({ blockType: 'table', title: 'معدل البناء الضوئي' })
    const grid = (table!.fields!.grid as { root: N }).root.children![0]!
    expect(grid.children!.map((r) => r.children!.map((c) => [c.headerState, text(c)]))).toEqual([
      [
        [1, 'النبات'],
        [1, 'المعدل'],
      ],
      [
        [0, 'القمح'],
        [0, '20'],
      ],
    ])

    expect(text(equation)).toBe('⟦معادلة: E=mc⟧')
    expect(text(image)).toBe('⟦صورة: خلية نباتية⟧')
    expect(hasImportMarks(article.body)).toBe(true)
    expect(text(sources)).toBe('المراجع')
    expect(typed!.listType).toBe('number')
    expect(article.counts).toMatchObject({
      headings: 3,
      footnotes: 1,
      tables: 1,
      untitledTables: 0,
      images: 1,
      equations: 1,
      sourceList: true,
    })
  })

  it('names what it can’t read', async () => {
    const problem = (data: ArrayBuffer) =>
      expect(readWord(data, 'a.docx')).rejects.toMatchObject({ problem: expect.any(String) })
    await problem(arrayBuffer(new TextEncoder().encode('ليس ملف وورد')))
    await expect(
      readWord(arrayBuffer(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0])), 'a.doc'),
    ).rejects.toMatchObject({ problem: 'oldFormat' })
  })
})

describe('markEquations', () => {
  it('marks displayed and inline equations once each and leaves other XML alone', () => {
    const math = (t: string) => `<m:oMath><m:r><m:t xml:space="preserve">${t}</m:t></m:r></m:oMath>`
    const out = markEquations(
      `<w:p>${math('a&lt;b')}<w:r/></w:p><w:p><m:oMathPara><m:oMathParaPr/>${math('c')}</m:oMathPara></w:p>`,
    )
    expect(out).not.toContain('m:')
    expect(out.match(/⟦معادلة/g)).toHaveLength(2)
    expect(out).toContain('⟦معادلة: a&lt;b⟧')
    expect(out).toContain('<w:r/>')
  })
})

describe('articleFromHtml', () => {
  it('takes a lone opening h1 as the title, else the file’s name', () => {
    expect(articleFromHtml('<h1>الخلية</h1><p>نص</p>', 'ملف').title).toBe('الخلية')
    const two = articleFromHtml('<h1>أ</h1><p>نص</p><h1>ب</h1><p>نص</p>', 'ملف')
    expect(two.title).toBe('ملف')
    expect(nodes(two).map((n) => n.type)).toEqual(['heading', 'paragraph', 'heading', 'paragraph'])
  })

  it('drops unsafe links and keeps their text', () => {
    const [p] = nodes(articleFromHtml('<p>انظر <a href="javascript:alert(1)">هنا</a></p>'))
    expect(JSON.stringify(p)).not.toContain('javascript')
    expect(text(p)).toBe('انظر هنا')
  })

  it('reads a one-cell table as text, and a note inside a table in brackets', () => {
    expect(
      nodes(articleFromHtml('<table><tr><td><p>إطار</p></td></tr></table>')).map((n) => n.type),
    ).toEqual(['paragraph'])
    const [table] = nodes(
      articleFromHtml(
        '<table><tr><td>أ<sup><a href="#footnote-1" id="footnote-ref-1">[1]</a></sup></td><td>ب</td></tr></table><ol><li id="footnote-1"><p>شرح <a href="#footnote-ref-1">↑</a></p></li></ol>',
      ),
    )
    const grid = JSON.stringify(table)
    expect(grid).not.toContain('footnote')
    expect(plainText((table!.fields as { grid: unknown }).grid)).toContain('أ (شرح)')
  })

  it('does not take a sentence about a table for its title', () => {
    const [p, table] = nodes(
      articleFromHtml('<p>نص عادي</p><table><tr><td>أ</td><td>ب</td></tr></table>'),
    )
    expect(p!.type).toBe('paragraph')
    expect(table!.fields!.title).toBeNull()
  })
})
