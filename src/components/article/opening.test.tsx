import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { MediaView } from '@/components/body/render'
import { ar } from '@/i18n/site'
import type { ArticleView } from '@/lib/articleView'

import { ArticleMain, LeadFigure, Summary, summaryParagraphs } from './ArticleMain'

const media: MediaView = {
  id: 7,
  url: '/api/media/file/lead.png',
  width: 1600,
  height: 900,
  alt: 'خلية نباتية تحت المجهر',
  caption: 'خلايا ورقة نبات الإيلوديا.',
  credit: 'ناسا',
  license: 'cc-by',
  sourceUrl: 'https://example.org/lead',
}

const infobox: ArticleView['infobox'] = {
  title: 'كائن حي',
  entries: [{ key: 'name', label: 'الاسم العلمي', kind: 'text', text: 'Elodea' }],
  nodes: new Map(),
}

describe('words', () => {
  it('follows Arabic plural rules in Arabic-Indic digits', () => {
    expect(ar.article.words(1)).toBe('كلمة واحدة')
    expect(ar.article.words(2)).toBe('كلمتان')
    expect(ar.article.words(3)).toBe('٣ كلمات')
    expect(ar.article.words(10)).toBe('١٠ كلمات')
    expect(ar.article.words(45)).toBe('٤٥ كلمة')
    expect(ar.article.words(100)).toBe('١٠٠ كلمة')
    expect(ar.article.words(103)).toBe('١٠٣ كلمات')
  })
})

describe('Summary', () => {
  it('splits the field into paragraphs, one per line', () => {
    expect(summaryParagraphs('  الأولى  هنا \n\n\r\nالثانية\n   ')).toEqual([
      'الأولى هنا',
      'الثانية',
    ])
  })

  it('heads the summary with its own word count and reading time', () => {
    const html = renderToStaticMarkup(<Summary text={'كلمة '.repeat(45) + '\nفقرة ثانية'} />)
    expect(html).toContain('<section class="mk-summary" id="summary"')
    expect(html).toContain('<h2 id="summary-title">الموجز</h2>')
    expect(html).toContain('<span>٤٧ كلمة</span>')
    expect(html).toContain('<span>دقيقة قراءة</span>')
    expect(html.match(/<p>/g)).toHaveLength(2)
  })

  it('renders nothing for a blank summary', () => {
    expect(renderToStaticMarkup(<Summary text={' \n '} />)).toBe('')
  })
})

describe('LeadFigure', () => {
  it('shows the image at once, with its caption and credit', () => {
    const html = renderToStaticMarkup(<LeadFigure media={media} />)
    expect(html).toContain('<figure class="mk-lead"')
    // Its size, so the style sheet holds its place before it loads (P5-02).
    expect(html).toContain(`--w:${media.width}px;--ratio:${media.width / media.height}`)
    expect(html).toContain('alt="خلية نباتية تحت المجهر"')
    expect(html).toContain('fetchPriority="high"')
    expect(html).not.toContain('loading="lazy"')
    expect(html).toContain('خلايا ورقة نبات الإيلوديا. <span class="mk-credit">')
    expect(html).toContain('<a href="https://example.org/lead" rel="noopener noreferrer">ناسا</a>')
    // The lead is not one of the body's numbered figures.
    expect(html).not.toContain('الشكل')
  })
})

describe('ArticleMain', () => {
  const classes = (html: string) => /class="(mk-article__grid[^"]*)"/.exec(html)?.[1]

  it('orders the opening, the infobox and the text', () => {
    const html = renderToStaticMarkup(
      <ArticleMain lead={media} summary="موجز" infobox={infobox}>
        <p>النص</p>
      </ArticleMain>,
    )
    expect(classes(html)).toBe('mk-article__grid mk-article__grid--aside mk-article__grid--opening')
    const at = (s: string) => html.indexOf(s)
    expect(at('mk-lead')).toBeLessThan(at('mk-summary'))
    expect(at('mk-summary')).toBeLessThan(at('mk-infobox'))
    expect(at('mk-infobox')).toBeLessThan(at('<p>النص</p>'))
  })

  it('drops the parts an article lacks', () => {
    const bare = renderToStaticMarkup(
      <ArticleMain summary="  " infobox={{ ...infobox!, entries: [] }}>
        <p>النص</p>
      </ArticleMain>,
    )
    expect(classes(bare)).toBe('mk-article__grid')
    expect(bare).not.toContain('mk-article__opening')
    expect(bare).not.toContain('mk-infobox')

    const aside = renderToStaticMarkup(
      <ArticleMain infobox={infobox}>
        <p>النص</p>
      </ArticleMain>,
    )
    expect(classes(aside)).toBe('mk-article__grid mk-article__grid--aside')
  })

  it('puts the contents in the margin after the infobox, alone when there is no infobox', () => {
    const contents = [
      { id: 'a', text: 'أ', children: [] },
      { id: 'b', text: 'ب', children: [] },
    ]
    const both = renderToStaticMarkup(
      <ArticleMain summary="موجز" infobox={infobox} contents={contents}>
        <p>النص</p>
      </ArticleMain>,
    )
    const at = (s: string) => both.indexOf(s)
    expect(at('mk-article__margin')).toBeLessThan(at('mk-infobox'))
    expect(at('mk-infobox')).toBeLessThan(at('mk-toc'))
    expect(at('mk-toc')).toBeLessThan(at('<p>النص</p>'))
    expect(both).toContain('class="mk-progress"')

    const alone = renderToStaticMarkup(
      <ArticleMain infobox={null} contents={contents}>
        <p>النص</p>
      </ArticleMain>,
    )
    expect(classes(alone)).toBe('mk-article__grid mk-article__grid--aside')
    expect(alone).toContain('mk-toc')
    expect(alone).not.toContain('mk-infobox')
  })
})
