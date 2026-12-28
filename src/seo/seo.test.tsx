import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { JsonLd } from '@/components/site/JsonLd'
import { ar } from '@/i18n/ar'

import { rssFeed, xmlText } from './rss'
import { absoluteUrl, breadcrumbLd, OG_IMAGE, openGraph, twitter, websiteLd } from './site'

/* SEO helpers (P5-01): addresses, card defaults, structured data and the RSS feed. */

const item = {
  title: 'الخلية & <النواة>',
  url: 'https://example.test/%D9%85',
  guid: 'https://example.test/a/MAA-000001',
  summary: 'ملخص "قصير" \u0001',
  publishedAt: '2026-12-29T09:00:00.000Z',
  authors: ['كاتب أول', 'كاتب ثان'],
}

describe('absoluteUrl', () => {
  it('percent-encodes Arabic paths on the site origin', () => {
    const url = absoluteUrl('/مقالة/خلية')
    expect(url).toMatch(/^https?:\/\/[^/]+\/%D9%85%D9%82%D8%A7%D9%84%D8%A9\/%D8%AE/)
    expect(decodeURI(new URL(url).pathname)).toBe('/مقالة/خلية')
  })
})

describe('card defaults', () => {
  it('fill in the site, the locale and the default image', () => {
    const og = openGraph({ title: 'عنوان' }) as Record<string, unknown>
    expect(og).toMatchObject({ siteName: ar.site.name, locale: 'ar_AR', type: 'website' })
    expect(og.images).toEqual([expect.objectContaining({ url: absoluteUrl(OG_IMAGE.url) })])
    expect(twitter()).toEqual({
      card: 'summary_large_image',
      images: [absoluteUrl(OG_IMAGE.url)],
    })
  })

  it("use the page's own image when it has one", () => {
    const image = { url: '/api/media/file/x.jpg', width: 800, height: 600, alt: 'صورة' }
    const og = openGraph({ type: 'article', image }) as Record<string, unknown>
    expect(og.type).toBe('article')
    expect(og.images).toEqual([
      { url: absoluteUrl(image.url), width: 800, height: 600, alt: 'صورة' },
    ])
    expect(og).not.toHaveProperty('image')
    expect(twitter(image).images).toEqual([absoluteUrl(image.url)])
  })
})

describe('structured data', () => {
  it('numbers breadcrumbs from one, with absolute items', () => {
    const ld = breadcrumbLd([
      { href: '/التصنيف', name: 'التصنيف' },
      { href: '/التصنيف/MAK-NSC', name: 'العلوم الطبيعية' },
    ])
    expect(ld.itemListElement.map((c) => c.position)).toEqual([1, 2])
    expect(ld.itemListElement[1].item).toBe(absoluteUrl('/التصنيف/MAK-NSC'))
  })

  it('gives the site search as a search action', () => {
    const target = websiteLd('/بحث').potentialAction.target.urlTemplate
    expect(target).toBe(`${absoluteUrl('/بحث')}?q={search_term_string}`)
  })

  it('cannot close its script element', () => {
    const html = renderToStaticMarkup(<JsonLd data={{ name: '</script><script>alert(1)' }} />)
    expect(html).not.toContain('</script><script>')
    expect(html).toContain('\\u003c/script>')
    const json = html.slice(html.indexOf('>') + 1, html.lastIndexOf('</'))
    expect(JSON.parse(json)).toEqual({
      name: '</script><script>alert(1)',
    })
  })
})

describe('RSS feed', () => {
  it('escapes text and drops characters XML forbids', () => {
    expect(xmlText(`a & <b> "c" 'd'\u0000\u000b`)).toBe(
      'a &amp; &lt;b&gt; &quot;c&quot; &apos;d&apos;',
    )
    expect(xmlText('سطر\nثان\t')).toBe('سطر\nثان\t')
  })

  it('builds an RSS 2.0 channel in Arabic with one item per article', () => {
    const xml = rssFeed({
      site: 'https://example.test',
      self: 'https://example.test/rss.xml',
      items: [item],
    })
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"')).toBe(true)
    expect(xml).toContain('<language>ar</language>')
    expect(xml).toContain(
      '<atom:link href="https://example.test/rss.xml" rel="self" type="application/rss+xml"/>',
    )
    expect(xml).toContain('<title>الخلية &amp; &lt;النواة&gt;</title>')
    expect(xml).toContain('<guid isPermaLink="true">https://example.test/a/MAA-000001</guid>')
    expect(xml).toContain('<pubDate>Tue, 29 Dec 2026 09:00:00 GMT</pubDate>')
    expect(xml).toContain('<lastBuildDate>Tue, 29 Dec 2026 09:00:00 GMT</lastBuildDate>')
    expect(xml.match(/<dc:creator>/g)).toHaveLength(2)
    expect(xml).toContain('<description>ملخص &quot;قصير&quot; </description>')
    expect(xml.match(/<item>/g)).toHaveLength(1)
  })

  it('is a valid empty channel before any article', () => {
    const xml = rssFeed({
      site: 'https://example.test',
      self: 'https://example.test/rss.xml',
      items: [],
    })
    expect(xml).not.toContain('<item>')
    expect(xml).not.toContain('lastBuildDate')
    expect(xml).toContain('</channel>')
  })
})
