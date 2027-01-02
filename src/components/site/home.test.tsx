import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { domains } from '@/content/domains'
import type { ArticleTeaser } from '@/lib/home'

import { ArticleRows, LeadArticle } from './HomeArticles'
import { HomeGates } from './HomeGates'

const article: ArticleTeaser = {
  id: 1,
  code: 'MAA-000001',
  title: 'التناضح العكسي',
  summary: 'موجز',
  level: 'C',
  domain: 'العلوم الهندسية والتقنية',
  domainCode: 'MAK-ENG',
  publishedAt: '2026-12-20T00:00:00.000Z',
  href: '/مقالة/التناضح-العكسي',
}

describe('HomeGates', () => {
  it('gives each of the seven fields a gate of its own colour and drawing', () => {
    const gates = domains.map((d) =>
      renderToStaticMarkup(<HomeGates domains={[{ ...d, linked: true }]} />).replace(d.name, ''),
    )
    expect(gates).toHaveLength(7)
    // The brand's own colour is the stand-in for a field that has none yet.
    for (const html of gates) expect(html).not.toContain('#5c1d3a')
    const drawings = gates.map((html) => html.slice(html.indexOf('<g transform')))
    expect(new Set(drawings).size).toBe(7)
  })

  it('links a field to its page only once it is in the approved tree', () => {
    const field = { code: 'MAK-NSC', name: 'العلوم' }
    expect(renderToStaticMarkup(<HomeGates domains={[{ ...field, linked: true }]} />)).toContain(
      'href="/التصنيف/MAK-NSC"',
    )
    expect(
      renderToStaticMarkup(<HomeGates domains={[{ ...field, linked: false }]} />),
    ).not.toContain('<a')
  })

  it('stands a gate for a field added later', () => {
    const html = renderToStaticMarkup(
      <HomeGates domains={[{ code: 'MAK-NEW', name: 'مجال جديد', linked: true }]} />,
    )
    expect(html).toContain('مجال جديد')
    expect(html).toContain('#5c1d3a')
  })
})

describe('Home articles', () => {
  it('sets an article in its field’s colour, with its title, field and date', () => {
    const html = renderToStaticMarkup(<LeadArticle article={article} />)
    expect(html).toContain('background-color:#b8441a')
    expect(html).toContain(`href="${article.href}"`)
    expect(html).toContain(article.domain as string)
    expect(html).toContain('٢٠ ديسمبر ٢٠٢٦')
  })

  it('shows an article that has no field or date', () => {
    const html = renderToStaticMarkup(
      <ArticleRows
        articles={[{ ...article, domain: null, domainCode: null, publishedAt: null }]}
      />,
    )
    expect(html).toContain(article.title)
    expect(html).not.toContain('<time')
  })
})
