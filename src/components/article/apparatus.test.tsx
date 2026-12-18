import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { articleContents, bodyContext } from '@/components/body/render'
import { ar } from '@/i18n/ar'
import {
  type ArticleLinks,
  correctionNotice,
  hasLinks,
  relationGroups,
  versionHistory,
} from '@/lib/articleApparatus'
import type { Article } from '@/payload-types'

import {
  apparatusContents,
  ArticleLinksSection,
  CorrectionNotice,
  CreditsSection,
  VersionsSection,
} from './Apparatus'

const t = ar.articleApparatus

const link = (id: number) => ({ href: `/مقالة/a${id}`, title: `مقالة ${id}`, code: `MAA-${id}` })
const visible = new Map([1, 2, 3, 4].map((id) => [id, link(id)]))

const noLinks: ArticleLinks = {
  relations: { broader: [], narrower: [], related: [] },
  crossLinks: [],
  dossier: null,
  relatedDossiers: [],
  terms: [],
}

const changelog: NonNullable<Article['changelog']> = [
  {
    id: 'a',
    version: '1.0',
    date: '2026-01-10T09:00:00.000Z',
    kind: 'first',
    note: 'النشر الأول.',
  },
  { id: 'b', version: '1.1', date: '2026-03-02T09:00:00.000Z', kind: 'minor', note: 'تدقيق لغوي' },
  {
    id: 'c',
    version: '2.0',
    date: '2026-06-20T09:00:00.000Z',
    kind: 'substantial',
    note: 'تصحيح نسبة',
    reason: 'كانت النسبة المذكورة خاطئة، وصُحّحت من المصدر.',
  },
]

describe('relationGroups', () => {
  it('reads incoming links from this end and keeps its own first, with its note', () => {
    const groups = relationGroups(
      10,
      [
        { article: 1, type: 'broader', note: ' أعمّ منها ' },
        { article: 2, type: 'related' },
      ],
      [
        // 3 lists this article as broader: 3 is narrower than it.
        { from: 3, to: 10, type: 'broader' },
        // 1 records the same link from its end: shown once, as this article has it.
        { from: 1, to: 10, type: 'narrower' },
      ],
      visible,
    )
    expect(groups.broader).toEqual([{ ...link(1), note: 'أعمّ منها' }])
    expect(groups.narrower).toEqual([link(3)])
    expect(groups.related).toEqual([link(2)])
  })

  it('leaves out articles readers cannot see and the article itself', () => {
    const groups = relationGroups(
      10,
      [
        { article: 9, type: 'related' },
        { article: 10, type: 'related' },
      ],
      [],
      visible,
    )
    expect(groups).toEqual({ broader: [], narrower: [], related: [] })
  })
})

describe('changelog helpers', () => {
  it('finds the notice a version carries, only for substantial or restored text', () => {
    expect(correctionNotice(changelog, '2.0')?.id).toBe('c')
    expect(correctionNotice(changelog, '1.1')).toBeNull()
    expect(correctionNotice(changelog, null)).toBeNull()
  })

  it('lists versions newest first without touching the record', () => {
    expect(versionHistory(changelog).map((e) => e.version)).toEqual(['2.0', '1.1', '1.0'])
    expect(changelog[0].version).toBe('1.0')
  })

  it('knows when there are no links', () => {
    expect(hasLinks(noLinks)).toBe(false)
    expect(hasLinks({ ...noLinks, terms: [link(1)] })).toBe(true)
  })
})

describe('ArticleLinksSection', () => {
  it('shows nothing without links', () => {
    expect(renderToStaticMarkup(<ArticleLinksSection links={noLinks} />)).toBe('')
  })

  it('shows each kind of link that exists, codes as Latin runs', () => {
    const html = renderToStaticMarkup(
      <ArticleLinksSection
        links={{
          ...noLinks,
          relations: { broader: [link(1)], narrower: [], related: [] },
          crossLinks: [
            {
              type: 'applied',
              links: [{ href: '/التصنيف/MAK-1', title: 'الهندسة', code: 'MAK-1', note: 'تطبيق' }],
            },
          ],
          dossier: { href: '/d/MAD-1', title: 'ملف الخلية', code: 'MAD-1' },
          terms: [{ href: '/t/MAC-1', title: 'الخلية', code: 'MAC-1' }],
        }}
      />,
    )
    expect(html).toContain('id="links"')
    expect(html).toContain(t.relations.broader)
    expect(html).not.toContain(t.relations.narrower)
    expect(html).toContain(t.crossLinks(ar.tree.linkTypes.applied))
    expect(html).toContain('<span lang="en" dir="ltr" class="mk-apparatus__code">MAK-1</span>')
    expect(html).toContain('تطبيق')
    expect(html).toContain(t.dossier)
    expect(html).not.toContain(t.relatedDossiers)
    expect(html).toContain('href="/t/MAC-1"')
  })
})

describe('CreditsSection', () => {
  const base = { code: 'MAA-00001', acknowledgements: null }

  it('always states the licence, and no feedback link without a contact address', () => {
    const html = renderToStaticMarkup(<CreditsSection article={base} />)
    expect(html).toContain('rel="license noopener"')
    expect(html).toContain('CC BY-SA 4.0')
    expect(html).not.toContain('mailto:')
    expect(html).not.toContain(t.editor)
  })

  it('applies the public rules for each disclosure', () => {
    const html = renderToStaticMarkup(
      <CreditsSection
        article={{
          ...base,
          scientificEditorName: 'د. سلمى',
          creditedReviewers: [{ id: 'r', name: 'د. يوسف', kind: 'external' }],
          disclosures: { coi: 'none', aiUse: 'assisted', aiStatement: 'لا يظهر' },
          acknowledgements: 'شكر للمختبر.',
        }}
        contactEmail="team@example.org"
      />,
    )
    expect(html).toContain('د. سلمى')
    expect(html).toContain(t.reviewKinds.external)
    expect(html).toContain(t.coiNone)
    expect(html).not.toContain(t.aiUse)
    expect(html).not.toContain('لا يظهر')
    expect(html).toContain('شكر للمختبر.')
    expect(html).toContain(
      `href="mailto:team@example.org?subject=${encodeURIComponent(t.feedbackSubject('MAA-00001'))}"`,
    )
  })

  it('shows a declared conflict and substantial AI use with their statements', () => {
    const html = renderToStaticMarkup(
      <CreditsSection
        article={{
          ...base,
          disclosures: {
            coi: 'declared',
            coiStatement: 'يعمل المؤلف مستشارًا للجهة.',
            aiUse: 'substantial',
            aiStatement: 'صيغت الترجمة الأولى بمساعدة أداة.',
          },
        }}
      />,
    )
    expect(html).toContain('يعمل المؤلف مستشارًا للجهة.')
    expect(html).not.toContain(t.coiNone)
    expect(html).toContain(t.aiUse)
    expect(html).toContain('صيغت الترجمة الأولى بمساعدة أداة.')
  })
})

describe('VersionsSection', () => {
  it('lists versions newest first, links the others and names this one', () => {
    const html = renderToStaticMarkup(
      <VersionsSection code="MAA-00001" changelog={changelog} current="1.1" />,
    )
    expect(html.indexOf('٢٫٠')).toBeLessThan(html.indexOf('١٫١'))
    expect(html).toContain('href="/a/MAA-00001/v/2.0"')
    expect(html).not.toContain('href="/a/MAA-00001/v/1.1"')
    expect(html).toContain('aria-current="true"')
    expect(html).toContain(t.changeKinds.substantial)
    expect(html).toContain('كانت النسبة المذكورة خاطئة')
    expect(html).toContain('تدقيق لغوي')
    expect(html.match(/النشر الأول/g)).toHaveLength(1)
    expect(html).toContain(t.current)
  })

  it('shows nothing before the first publication', () => {
    expect(
      renderToStaticMarkup(<VersionsSection code="MAA-1" changelog={[]} current={null} />),
    ).toBe('')
  })
})

describe('CorrectionNotice', () => {
  it('says when and why, and points to the history', () => {
    const html = renderToStaticMarkup(<CorrectionNotice entry={changelog[2]} />)
    expect(html).toContain(t.notice)
    expect(html).toContain('الإصدار ٢٫٠')
    expect(html).toContain('كانت النسبة المذكورة خاطئة')
    expect(html).toContain('href="#versions"')
  })
})

describe('contents', () => {
  it('adds the apparatus sections after the references', () => {
    const body = {
      root: {
        type: 'root',
        children: ['أ', 'ب'].map((text) => ({
          type: 'heading',
          tag: 'h2',
          children: [{ type: 'text', text, version: 1 }],
          version: 1,
        })),
        version: 1,
      },
    }
    const ctx = bodyContext(body, {
      references: new Map(),
      media: new Map(),
      articles: new Map(),
    })
    const ids = articleContents(body, ctx, apparatusContents(noLinks, changelog)).map((e) => e.id)
    expect(ids.slice(-2)).toEqual(['credits', 'versions'])
    expect(ids).not.toContain('links')
  })
})
