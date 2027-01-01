import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { metaFacts } from '@/lib/articlePage'
import type { BylineAuthor } from '@/lib/articleView'

import { Byline } from './Byline'
import { MetaStrip } from './MetaStrip'

const author = (over: Partial<BylineAuthor>): BylineAuthor => ({
  id: 1,
  nameAr: 'سارة',
  nameEn: null,
  title: null,
  affiliation: null,
  bio: null,
  orcid: null,
  href: null,
  ...over,
})

describe('metaFacts', () => {
  const now = new Date('2026-12-17T12:00:00Z')

  it('states the last review only when it fell on another day', () => {
    const published = '2026-03-01T08:00:00Z'
    expect(
      metaFacts({ publishedAt: published, reviewedAt: '2026-03-01T20:00:00Z' }, now),
    ).toMatchObject({ publishedAt: published, reviewedAt: null })
    expect(
      metaFacts({ publishedAt: published, reviewedAt: '2026-09-10T08:00:00Z' }, now).reviewedAt,
    ).toBe('2026-09-10T08:00:00Z')
  })

  it('compares days in the site’s time zone', () => {
    // 22:30 UTC on 1 March is 2 March in Riyadh.
    expect(
      metaFacts({ publishedAt: '2026-03-01T10:00:00Z', reviewedAt: '2026-03-01T22:30:00Z' }, now)
        .reviewedAt,
    ).toBe('2026-03-01T22:30:00Z')
  })

  it('says the periodic review is due once its date has passed', () => {
    expect(metaFacts({ reviewDueAt: '2026-12-01T00:00:00Z' }, now).reviewDue).toBe(true)
    expect(metaFacts({ reviewDueAt: '2027-06-01T00:00:00Z' }, now).reviewDue).toBe(false)
    expect(metaFacts({}, now).reviewDue).toBe(false)
  })
})

describe('MetaStrip', () => {
  const html = (facts = metaFacts({ publishedAt: '2026-03-01T08:00:00Z' })) =>
    renderToStaticMarkup(
      <MetaStrip
        article={{ code: 'MAA-000123', level: 'B', versionNumber: '2.1', reviewLevel: 'external' }}
        facts={facts}
        minutes={7}
      />,
    )

  it('states code, level, version, date, review and reading time', () => {
    const out = html()
    expect(out).toContain('<span lang="en" dir="ltr" class="mk-meta__code">MAA-000123</span>')
    expect(out).toContain('B تخصصي')
    expect(out).toContain('href="/a/MAA-000123/v/2.1"')
    expect(out).toContain('٢٫١')
    expect(out).toContain('dateTime="2026-03-01T08:00:00Z"')
    expect(out).toContain('تحكيم خارجي')
    expect(out).toContain('٧ دقائق قراءة')
    expect(out).not.toContain('آخر مراجعة')
  })

  it('leaves out what is not true of the article', () => {
    const out = renderToStaticMarkup(
      <MetaStrip
        article={{ code: null, level: null, versionNumber: null, reviewLevel: null }}
        facts={metaFacts({})}
        minutes={0}
      />,
    )
    expect(out).toBe('<dl class="mk-meta"></dl>')
  })

  it('says when the article had no complete review (Doc 2 §15.1), and that one is due', () => {
    const strip = (reviewDueAt?: string) =>
      renderToStaticMarkup(
        <MetaStrip
          article={{ code: null, level: null, versionNumber: null, reviewLevel: 'none' }}
          facts={metaFacts({ reviewDueAt }, new Date('2027-01-01T00:00:00Z'))}
          minutes={0}
        />,
      )
    expect(strip()).toContain('دون مراجعة مكتملة')
    expect(strip()).not.toContain('mk-meta__due')
    const due = strip('2026-06-01T00:00:00Z')
    expect(due).toContain('mk-meta__due')
    expect(due).toContain('دون مراجعة مكتملة')
  })
})

describe('Byline', () => {
  it('gives a name with a profile its card, and leaves a bare name as text', () => {
    const out = renderToStaticMarkup(
      <Byline
        authors={[
          author({
            id: 1,
            nameAr: 'سارة',
            nameEn: 'Sara',
            title: 'أستاذة',
            affiliation: 'جامعة',
            bio: 'نبذة',
            orcid: '0000-0002-1825-0097',
          }),
          author({ id: 2, nameAr: 'خالد' }),
        ]}
      />,
    )
    expect(out).toContain('aria-expanded="false"')
    expect(out).toContain('aria-label="نبذة عن سارة"')
    expect(out).toContain('hidden=""')
    expect(out).toContain('أستاذة، جامعة')
    expect(out).toContain('href="https://orcid.org/0000-0002-1825-0097"')
    expect(out).toContain('، <span>خالد</span>')
    expect(out.match(/<button/g)).toHaveLength(1)
  })

  it("links to the author's page: from the card, or the bare name itself", () => {
    const out = renderToStaticMarkup(
      <Byline
        authors={[
          author({ id: 1, nameAr: 'سارة', bio: 'نبذة', href: '/المؤلفون/سارة' }),
          author({ id: 2, nameAr: 'خالد', href: '/المؤلفون/خالد' }),
        ]}
      />,
    )
    expect(out).toContain('<a href="/المؤلفون/سارة">صفحة المؤلف</a>')
    expect(out).toContain('<a class="mk-byline__link" href="/المؤلفون/خالد">خالد</a>')
  })

  it('shows nothing without authors', () => {
    expect(renderToStaticMarkup(<Byline authors={[]} />)).toBe('')
  })
})
