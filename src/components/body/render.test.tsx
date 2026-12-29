import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { CslItem } from '@/lib/csl'
import { formatYear, resolveInfobox } from '@/lib/infobox'
import { outline, readingMinutes, slugifyHeading } from '@/lib/body/outline'

import { Bibliography } from './Bibliography'
import { Infobox } from './Infobox'
import { ArticleBody, type BodyData, bodyContext, Footnotes, type MediaView } from './render'

/* Fixtures -------------------------------------------------------------------------------- */

let ids = 0
const id = () => `n${++ids}`

const t = (text: string, format = 0) => ({ type: 'text', text, format, version: 1 })
const p = (...children: object[]) => ({ type: 'paragraph', direction: 'rtl', children })
const h = (tag: string, text: string) => ({ type: 'heading', tag, children: [t(text)] })
const root = (...children: object[]) => ({ root: { type: 'root', children } })
const block = (blockType: string, fields: Record<string, unknown>) => ({
  type: 'block',
  fields: { id: id(), blockType, ...fields },
})
const inline = (blockType: string, fields: Record<string, unknown>) => ({
  type: 'inlineBlock',
  fields: { id: id(), blockType, ...fields },
})
const link = (fields: Record<string, unknown>, text = 'رابط') => ({
  type: 'link',
  fields: { newTab: false, ...fields },
  children: [t(text)],
})

const khatib: CslItem = {
  type: 'article-journal',
  title: 'أثر الحرارة في النبات',
  language: 'ar',
  author: [{ family: 'الخطيب', given: 'محمد' }],
  issued: { 'date-parts': [[2020]] },
  'container-title': 'مجلة العلوم',
}
const darwin: CslItem = {
  type: 'book',
  title: 'On the origin of species',
  language: 'en',
  author: [{ family: 'Darwin', given: 'Charles' }],
  issued: { 'date-parts': [[1859]] },
  publisher: 'John Murray',
  custom: { 'archived-url': 'https://web.archive.org/web/2020/https://example.org/origin' },
}
const photo: MediaView = {
  id: 7,
  url: '/api/media/file/cell.png',
  width: 1200,
  height: 800,
  alt: 'خلية نباتية تحت المجهر',
  caption: 'تعليق الصورة في المكتبة',
  credit: 'ناسا',
  license: 'cc-by',
  sourceUrl: 'https://images.nasa.gov/x',
}

const data = (over: Partial<BodyData> = {}): BodyData => ({
  references: new Map([
    ['1', khatib],
    ['2', darwin],
  ]),
  media: new Map([['7', photo]]),
  articles: new Map([['30', { href: '/مقالة/التمثيل-الضوئي', title: 'التمثيل الضوئي' }]]),
  ...over,
})

const render = (state: object, d = data()) =>
  renderToStaticMarkup(<ArticleBody state={state} ctx={bodyContext(state, d)} />)

/* Text, headings, lists --------------------------------------------------------------------- */

describe('ArticleBody: text', () => {
  it('renders paragraphs, formats, lists, quotations and English passages', () => {
    const html = render(
      root(
        p(t('عريض', 1), t(' '), t('مائل', 2), t(' H'), t('2', 32), t('O و x'), t('2', 64)),
        p(),
        { type: 'paragraph', direction: 'ltr', children: [t('An English passage')] },
        {
          type: 'list',
          listType: 'number',
          start: 3,
          children: [
            { type: 'listitem', children: [t('أول')] },
            {
              type: 'listitem',
              children: [
                {
                  type: 'list',
                  listType: 'bullet',
                  children: [{ type: 'listitem', children: [t('فرعي')] }],
                },
              ],
            },
          ],
        },
        { type: 'quote', children: [t('اقتباس'), { type: 'linebreak' }, t('سطر')] },
      ),
    )
    expect(html).toContain(
      '<p><strong>عريض</strong> <em>مائل</em> H<sub>2</sub>O و x<sup>2</sup></p>',
    )
    expect(html).not.toContain('<p></p>')
    expect(html).toContain('<p dir="ltr" lang="en">An English passage</p>')
    expect(html).toContain(
      '<ol start="3"><li>أول</li><li class="mk-li--nested"><ul><li>فرعي</li></ul></li></ol>',
    )
    expect(html).toContain('<blockquote>اقتباس<br/>سطر</blockquote>')
  })

  it('gives headings anchors, unique and clear of the page’s own', () => {
    const state = root(
      h('h2', 'التمثيل الضوئيّ'),
      h('h3', 'المراحل: الضوئية'),
      h('h2', 'التمثيل الضوئي'),
      h('h2', 'المراجع'),
      h('h4', '!!!'),
    )
    expect(outline(state).headings).toEqual([
      { id: 'التمثيل-الضوئي', level: 2, text: 'التمثيل الضوئيّ' },
      { id: 'المراحل-الضوئية', level: 3, text: 'المراحل: الضوئية' },
      { id: 'التمثيل-الضوئي-2', level: 2, text: 'التمثيل الضوئي' },
      { id: 'المراجع', level: 2, text: 'المراجع' },
      { id: 'section', level: 4, text: '!!!' },
    ])
    expect(render(state)).toContain('<h2 id="التمثيل-الضوئي-2">التمثيل الضوئي</h2>')
    expect(slugifyHeading('References')).toBe('references')
    expect(outline(root(h('h2', 'References'))).headings[0]!.id).toBe('references-2')
  })

  it('counts words for the reading time', () => {
    const state = root(p(t('واحد اثنان ثلاثة')), p(t('أربعة'), inline('math', { tex: 'x^2' })))
    expect(outline(state).words).toBe(4)
    expect(readingMinutes(0)).toBe(0)
    expect(readingMinutes(50)).toBe(1)
    expect(readingMinutes(1800)).toBe(10)
  })

  it('renders nothing it doesn’t know, except its text', () => {
    const html = render(
      root(
        p({ type: 'mystery', children: [t('نص')] }, { type: 'mystery', html: '<script>' }),
        block('unknown', { html: '<script>alert(1)</script>' }),
      ),
    )
    expect(html).toBe('<div class="mk-body"><p>نص</p></div>')
  })
})

/* Links --------------------------------------------------------------------------------- */

describe('ArticleBody: links', () => {
  it('links safe addresses, opens new tabs only when asked', () => {
    const html = render(
      root(
        p(
          link({ linkType: 'custom', url: 'https://who.int', newTab: true }),
          link({ linkType: 'custom', url: '/التصنيف/MAK-ELS' }),
          link({ linkType: 'custom', url: 'mailto:info@example.org' }),
        ),
      ),
    )
    expect(html).toContain(
      '<a href="https://who.int" rel="noopener noreferrer" target="_blank">رابط</a>',
    )
    expect(html).toContain('<a href="/التصنيف/MAK-ELS">رابط</a>')
    expect(html).toContain('<a href="mailto:info@example.org">رابط</a>')
  })

  it('never links an unsafe address, even one stored before the check', () => {
    const html = render(
      root(
        p(
          link({ linkType: 'custom', url: 'javascript:alert(1)' }, 'أ'),
          link({ linkType: 'custom', url: 'data:text/html,x' }, 'ب'),
          link({ linkType: 'custom', url: '//evil.example' }, 'ج'),
        ),
      ),
    )
    expect(html).toBe('<div class="mk-body"><p>أبج</p></div>')
  })

  it('links public articles and names the rest', () => {
    const html = render(
      root(
        p(
          link({ linkType: 'internal', doc: { relationTo: 'articles', value: 30 } }, 'منشورة'),
          link(
            { linkType: 'internal', doc: { relationTo: 'articles', value: { id: 31 } } },
            'مسودة',
          ),
        ),
      ),
    )
    expect(html).toContain('<a href="/مقالة/التمثيل-الضوئي">منشورة</a>')
    expect(html).toContain('مسودة</p>')
    expect(html).not.toContain('31')
  })
})

/* Citations and footnotes ------------------------------------------------------------------ */

describe('ArticleBody: citations', () => {
  it('cites author–date, linked to the reference list, Latin sources left-to-right', () => {
    const html = render(
      root(
        p(
          t('نص '),
          inline('citation', { reference: 1, locator: '25-27' }),
          t(' و'),
          inline('citation', { reference: { id: 2 }, mode: 'narrative' }),
          inline('citation', { reference: 99 }),
        ),
      ),
    )
    expect(html).toContain(
      '<a class="mk-cite" href="#ref-1" id="cite-1-1">(الخطيب، 2020، ص 25–27)</a>',
    )
    expect(html).toContain(
      '<a class="mk-cite" href="#ref-2" id="cite-2-1" dir="ltr" lang="en">Darwin (1859)</a>',
    )
    expect(html).not.toContain('ref-99')
  })

  it('tells same-author, same-year works apart, as the reference list does', () => {
    const one: CslItem = { ...khatib, title: 'أ' }
    const two: CslItem = { ...khatib, title: 'ب' }
    const d = data({
      references: new Map([
        ['1', two],
        ['2', one],
      ]),
    })
    const html = render(root(p(inline('citation', { reference: 1 }))), d)
    expect(html).toContain('(الخطيب، 2020ب)')
    const list = renderToStaticMarkup(<Bibliography data={d} />)
    expect(list).toMatch(/id="ref-1"[^>]*>[^]*2020ب/)
    expect(list).toMatch(/id="ref-2"[^>]*>[^]*2020أ/)
  })

  it('numbers footnotes by position and links both ways, citations inside included', () => {
    const note = (text: string, ...more: object[]) =>
      inline('footnote', { note: root(p(t(text), ...more)) })
    const state = root(
      p(t('أول'), note('ملاحظة أولى')),
      h('h2', 'قسم'),
      p(t('ثانٍ'), note('ملاحظة ثانية ', inline('citation', { reference: 1 }))),
    )
    const html = render(state)
    expect(html).toContain(
      '<sup class="mk-fn-ref"><a href="#fn-1" id="fnref-1" aria-label="الهامش 1">[1]</a></sup>',
    )
    expect(html).toContain('href="#fn-2" id="fnref-2"')
    const notes = renderToStaticMarkup(<Footnotes state={state} ctx={bodyContext(state, data())} />)
    expect(notes).toContain('<h2 id="footnotes">الهوامش</h2>')
    expect(notes).toContain(
      '<li id="fn-1" value="1">ملاحظة أولى <span class="mk-backlinks"><a href="#fnref-1"',
    )
    expect(notes).toContain(
      'ملاحظة ثانية <a class="mk-cite" href="#ref-1" id="cite-1-1">(الخطيب، 2020)</a>',
    )
    const none = root(p(t('بلا هوامش')))
    expect(renderToStaticMarkup(<Footnotes state={none} ctx={bodyContext(none, data())} />)).toBe(
      '',
    )
  })
})

/* Blocks --------------------------------------------------------------------------------- */

describe('ArticleBody: blocks', () => {
  it('numbers figures, with caption, credit and licence', () => {
    const html = render(
      root(
        block('figure', { media: 7, caption: root(p(t('خلية '), t('Elodea', 2))) }),
        block('figure', { media: { id: 7 }, size: 'wide' }),
        block('figure', { media: 8 }),
      ),
    )
    expect(html).toContain('<figure id="figure-1" class="mk-figure mk-figure--column">')
    expect(html).toContain('alt="خلية نباتية تحت المجهر"')
    expect(html).toContain('<span class="mk-figure__label">الشكل 1:</span> خلية <em>Elodea</em>')
    expect(html).toContain(
      'المصدر: <a href="https://images.nasa.gov/x" rel="noopener noreferrer">ناسا</a> · المشاع الإبداعي: نسب المصنف (CC BY)',
    )
    // The second figure falls back to the library caption; the third's image isn't public.
    expect(html).toContain('<figure id="figure-2" class="mk-figure mk-figure--wide">')
    expect(html).toContain('الشكل 2:</span> تعليق الصورة في المكتبة')
    expect(html).not.toContain('figure-3')
  })

  it('shows a gallery’s public images and its caption', () => {
    const html = render(
      root(block('gallery', { images: [7, { id: 8 }, 7], caption: root(p(t('مراحل'))) })),
    )
    expect(html.match(/<li>/g)).toHaveLength(2)
    expect(html).toContain('<figcaption>مراحل</figcaption>')
  })

  it('numbers tables, with header cells, merged cells and a source line', () => {
    const cell = (text: string, headerState = 0, colSpan = 1) => ({
      type: 'tablecell',
      headerState,
      colSpan,
      children: [p(t(text))],
    })
    const grid = root({
      type: 'table',
      children: [
        { type: 'tablerow', children: [cell('العنصر', 1), cell('الرمز', 1)] },
        { type: 'tablerow', children: [cell('هيدروجين', 2), cell('H')] },
        { type: 'tablerow', children: [cell('مجموع', 0, 2)] },
      ],
    })
    const html = render(
      root(
        block('table', {
          title: 'عناصر',
          grid,
          source: root(p(inline('citation', { reference: 1 }))),
        }),
      ),
    )
    expect(html).toContain('<figure id="table-1" class="mk-table" aria-labelledby="table-1-title">')
    expect(html).toContain(
      '<figcaption id="table-1-title"><span class="mk-table__label">الجدول 1:</span> عناصر</figcaption>',
    )
    expect(html).toContain('role="region" aria-labelledby="table-1-title" tabindex="0"')
    expect(html).toContain('<thead><tr><th scope="col"><p>العنصر</p></th>')
    expect(html).toContain('<tr><th scope="row"><p>هيدروجين</p></th><td><p>H</p></td></tr>')
    expect(html).toContain('<td colSpan="2">')
    expect(html).toContain(
      '<p class="mk-table__source">المصدر: <a class="mk-cite" href="#ref-1" id="cite-1-1">',
    )
  })

  it('renders formulas with KaTeX, left-to-right', () => {
    const html = render(
      root(
        p(inline('math', { tex: 'E = mc^2' }), inline('chem', { formula: 'H2O' })),
        block('equation', { notation: 'chem', tex: '2H2 + O2 -> 2H2O' }),
        block('equation', { notation: 'math', tex: '\\frac{1}{0' }),
      ),
    )
    expect(html).toContain('<span class="mk-formula" dir="ltr"><span class="katex">')
    expect(html).toContain('<div class="mk-formula mk-formula--display" dir="ltr">')
    expect(html).toContain('<math')
    expect(html).toContain('<code>\\frac{1}{0</code>')
  })

  it('renders callouts by kind, with their title and body', () => {
    const html = render(
      root(
        block('callout', { kind: 'definition', title: 'الانقسام', body: root(p(t('تعريف'))) }),
        block('callout', { kind: 'nope', body: root(p(t('ملاحظة'))) }),
      ),
    )
    expect(html).toContain(
      '<aside class="mk-callout mk-callout--definition" role="note"><p class="mk-callout__label"><strong>تعريف</strong>: الانقسام</p><p>تعريف</p></aside>',
    )
    expect(html).toContain('mk-callout--note')
  })

  it('embeds videos from the parsed address only', () => {
    const html = render(
      root(
        block('video', {
          url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42',
          title: 'شرح',
          credit: 'قناة العلوم',
        }),
        block('video', { url: 'https://evil.example/embed', title: 'لا' }),
      ),
    )
    expect(html).toContain('src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=42"')
    expect(html).toContain('title="شرح"')
    expect(html).toContain('<figcaption>شرح <span class="mk-credit">المصدر: قناة العلوم</span>')
    expect(html).not.toContain('evil')
  })

  it('links authority identifiers to the authority’s own record', () => {
    const html = render(
      root(
        p(
          inline('authority', { authority: 'mesh', identifier: 'd009369' }),
          inline('authority', { authority: 'mesh', identifier: '"><script>' }),
          link({ linkType: 'custom', url: 'https://x.org' }, ''),
        ),
      ),
    )
    expect(html).toContain(
      '<a class="mk-authority" href="https://meshb.nlm.nih.gov/record/ui?ui=D009369" rel="noopener noreferrer external" dir="ltr" lang="en">MeSH: D009369</a>',
    )
    expect(html).not.toContain('script')
  })

  it('links terms to their published concept, with the definition on hover', () => {
    const html = render(
      root(
        p(
          inline('glossaryTerm', { text: 'خوارزمية', concept: 5 }),
          t(' و'),
          inline('glossaryTerm', { text: 'مسودة', concept: 6 }),
        ),
      ),
      data({ concepts: new Map([['5', { href: '/t/MAC-000005', definition: 'تعريف "دقيق"' }]]) }),
    )
    expect(html).toContain(
      '<a class="mk-term" href="/t/MAC-000005" title="تعريف &quot;دقيق&quot;">خوارزمية</a>',
    )
    // A concept readers can't see leaves the words as plain text.
    expect(html).toContain(' ومسودة')
  })

  it('never nests links', () => {
    const html = render(
      root(
        p({
          type: 'link',
          fields: { linkType: 'custom', url: 'https://x.org' },
          children: [
            t('انظر '),
            inline('citation', { reference: 1 }),
            inline('authority', { authority: 'wikidata', identifier: 'Q42' }),
          ],
        }),
      ),
    )
    expect(html.match(/<a /g)).toHaveLength(1)
    expect(html).toContain('<bdi>(الخطيب، 2020)</bdi>')
  })
})

describe('ArticleBody: back-links (P3-09)', () => {
  const note = (...children: object[]) => inline('footnote', { note: root(p(...children)) })
  const cite = (reference: number) => inline('citation', { reference })

  it("numbers each reference's citations in reading order: text, shown blocks, then notes", () => {
    const state = root(
      p(t('أ '), cite(1), note(t('هامش '), cite(1)), t(' '), cite(2)),
      block('callout', { kind: 'note', body: root(p(cite(1))) }),
      // A figure whose image isn't shown: its caption's citation is no place to return to.
      block('figure', { id: 'f', media: 404, caption: root(p(cite(1))) }),
      p(link({ url: 'https://example.org' }), cite(99)),
      p(cite(1)),
    )
    const ctx = bodyContext(state, data())
    expect(ctx.citedFrom.get('1')).toEqual(['cite-1-1', 'cite-1-2', 'cite-1-3', 'cite-1-4'])
    expect(ctx.citedFrom.get('2')).toEqual(['cite-2-1'])
    expect(ctx.citedFrom.has('99')).toBe(false)
    const html = render(state)
    // The callout's citation is second; the note's (rendered in the notes) is last.
    expect(html).toMatch(/mk-callout[^]*id="cite-1-2"/)
    expect(html).toContain('id="cite-1-3"')
    expect(html).not.toContain('id="cite-1-4"')
    const notes = renderToStaticMarkup(<Footnotes state={state} ctx={ctx} />)
    expect(notes).toContain('id="cite-1-4"')
  })

  it('leaves a citation inside a link without an anchor', () => {
    const state = root(p({ ...link({ url: 'https://example.org' }), children: [cite(1)] }))
    const ctx = bodyContext(state, data())
    expect(ctx.citedFrom.size).toBe(0)
    expect(render(state)).not.toContain('id="cite-')
  })

  it('links each reference back: one mark for one place, numbered marks for several', () => {
    const citations = new Map([
      ['1', ['cite-1-1', 'cite-1-2']],
      ['2', ['cite-2-1']],
    ])
    const html = renderToStaticMarkup(<Bibliography data={data()} citations={citations} />)
    expect(html).toContain('class="mk-ref__entry"')
    expect(html).toContain(
      '<a href="#cite-2-1" aria-label="العودة إلى موضع الاستشهاد بهذا المرجع في النص"><svg',
    )
    expect(html).toMatch(/<a href="#cite-1-1" aria-label="[^"]*الموضع ١[^"]*">١<\/a>/)
    expect(html).toMatch(/<a href="#cite-1-2" aria-label="[^"]*الموضع ٢[^"]*">٢<\/a>/)
    // Listed but not cited in the text: no back-link.
    expect(renderToStaticMarkup(<Bibliography data={data()} />)).not.toContain('mk-backlinks')
  })
})

/* Reference list and infobox ----------------------------------------------------------------- */

describe('Bibliography', () => {
  it('lists Arabic sources first, each with its anchor and archived copy', () => {
    const html = renderToStaticMarkup(<Bibliography data={data()} />)
    expect(html).toContain('<h2 id="references">المراجع</h2>')
    expect(html.indexOf('id="ref-1"')).toBeLessThan(html.indexOf('id="ref-2"'))
    expect(html).toContain('<li id="ref-1" dir="rtl">')
    // The entry is marked English; its archive and back links, beside it, stay Arabic.
    expect(html).toContain('<li id="ref-2" dir="ltr"><span class="mk-ref__entry" lang="en">')
    expect(html).toContain('<i>On the origin of species</i>')
    expect(html).toContain(
      '<a class="mk-archived" href="https://web.archive.org/web/2020/https://example.org/origin" rel="noopener noreferrer">نسخة مؤرشفة</a>',
    )
    expect(renderToStaticMarkup(<Bibliography data={data({ references: new Map() })} />)).toBe('')
  })
})

describe('Infobox', () => {
  it('shows each kind of entry, nodes by name and linked', () => {
    const entries = resolveInfobox(
      [
        { key: 'nameEn', label: 'الاسم الإنجليزي', kind: 'text', required: false },
        { key: 'uses', label: 'التطبيقات', kind: 'list', required: false },
        { key: 'year', label: 'سنة الاكتشاف', kind: 'year', required: false },
        { key: 'mesh', label: 'MeSH', kind: 'authority', authority: 'mesh', required: false },
        { key: 'field', label: 'المجال', kind: 'node', required: false },
        { key: 'formula', label: 'الصيغة', kind: 'formula', required: false },
      ],
      [
        { key: 'nameEn', value: 'Photosynthesis' },
        { key: 'uses', value: 'الزراعة\nالطاقة' },
        { key: 'year', value: '-300' },
        { key: 'mesh', value: 'D010788' },
        { key: 'field', value: 'MAK-ELS' },
        { key: 'formula', value: 'C6H12O6' },
      ],
    )
    const html = renderToStaticMarkup(
      <Infobox
        title="التمثيل الضوئي"
        entries={entries}
        nodes={new Map([['MAK-ELS', 'علوم الحياة']])}
      />,
    )
    expect(html).toContain('<dt>الاسم الإنجليزي</dt><dd>Photosynthesis</dd>')
    expect(html).toContain('<ul role="list"><li>الزراعة</li><li>الطاقة</li></ul>')
    expect(html).toContain(`<dd>${formatYear(-300)}</dd>`)
    expect(html).toContain('href="https://meshb.nlm.nih.gov/record/ui?ui=D010788"')
    expect(html).toContain('<a href="/التصنيف/MAK-ELS">علوم الحياة</a>')
    expect(html).toContain('class="katex"')
    expect(renderToStaticMarkup(<Infobox title="x" entries={[]} />)).toBe('')
  })
})
