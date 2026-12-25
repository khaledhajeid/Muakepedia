import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { shellSettings } from '@/lib/siteSettings'

import { ariaCurrent, headerLinks, isCurrent, type NavLink, siteSections } from './nav'
import { Masthead } from './SiteHeader'
import { Colophon } from './SiteFooter'

// The page components read the settings through Payload; these tests pass them in.
vi.mock('@/lib/loadSiteSettings', () => ({ loadShellSettings: async () => shellSettings(null) }))
// The masthead's search field navigates to a suggestion; no app router is mounted here.
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ push: () => {} }),
}))

const empty = shellSettings(null)

const links: NavLink[] = [
  { href: '/التصنيف', label: 'شجرة التصنيف', header: true },
  { href: '/عن-الموسوعة', label: 'عن الموسوعة', header: true },
  { href: '/السياسة-التحريرية', label: 'السياسة التحريرية' },
]

describe('shellSettings', () => {
  it('shows nothing that is not set', () => {
    expect(empty).toEqual({ email: null, phone: null, address: null, socials: [], banner: null })
  })

  it('keeps set values, trimmed, with a dialable phone link', () => {
    const s = shellSettings({
      contactEmail: ' info@example.org ',
      phone: '+966  55 123 4567',
      address: ' الرياض ',
      socials: [{ platform: 'x', url: 'https://x.com/example' }],
      banner: { enabled: true, text: 'إصدار تجريبي' },
    })
    expect(s).toEqual({
      email: 'info@example.org',
      phone: { display: '+966 55 123 4567', href: 'tel:+966551234567' },
      address: 'الرياض',
      socials: [{ platform: 'x', url: 'https://x.com/example' }],
      banner: 'إصدار تجريبي',
    })
  })

  it('drops what the global would refuse, should it be stored anyway', () => {
    const s = shellSettings({
      contactEmail: 'not an email',
      phone: 'javascript:alert(1)',
      socials: [
        { platform: 'x', url: 'javascript:alert(1)' },
        { platform: 'facebook', url: 'http://facebook.com/example' },
        { platform: 'youtube', url: '//youtube.com/example' },
        { platform: 'telegram', url: 'https://t.me/a b' },
      ],
      banner: { enabled: false, text: 'مخفي' },
    })
    expect(s).toEqual(empty)
  })

  it('shows no banner without text', () => {
    expect(shellSettings({ banner: { enabled: true, text: '  ' } }).banner).toBeNull()
  })
})

describe('isCurrent', () => {
  it('matches the page and those under it, decoded and without a trailing slash', () => {
    expect(isCurrent('/%D8%A7%D9%84%D8%AA%D8%B5%D9%86%D9%8A%D9%81', '/التصنيف')).toBe(true)
    expect(isCurrent('/التصنيف/MAK-001/', '/التصنيف')).toBe(true)
    expect(isCurrent('/التصنيفات', '/التصنيف')).toBe(false)
    expect(isCurrent('/بحث', '/')).toBe(false)
    expect(isCurrent('/', '/')).toBe(true)
    expect(isCurrent('/%E0%A4%A', '/')).toBe(false)
    expect(isCurrent(null, '/')).toBe(false)
    // A prerendered page knows itself by its internal route.
    expect(isCurrent('/tree', '/التصنيف')).toBe(true)
    expect(isCurrent('/search', '/بحث')).toBe(true)
  })

  it('lists only header sections in the masthead', () => {
    expect(headerLinks(links).map((l) => l.href)).toEqual(['/التصنيف', '/عن-الموسوعة'])
  })
})

describe('siteSections', () => {
  const none = { articles: false, authors: false, about: false, policies: false, contact: false }
  const hrefs = (content: Partial<typeof none>) =>
    siteSections({ ...none, ...content }).map((l) => l.href)

  it('lists only the tree while no other section has anything on it', () => {
    expect(hrefs({})).toEqual(['/التصنيف'])
  })

  it('lists each section once it has something to show', () => {
    expect(hrefs({ articles: true })).toEqual(['/التصنيف', '/الفهرس'])
    expect(hrefs({ articles: true, authors: true })).toEqual(['/التصنيف', '/الفهرس', '/المؤلفون'])
    expect(hrefs({ about: true, policies: true, contact: true })).toEqual([
      '/التصنيف',
      '/عن-الموسوعة',
      '/السياسات',
      '/اتصل-بنا',
    ])
  })

  it('puts the tree, the index and about in the masthead row', () => {
    const all = siteSections({
      articles: true,
      authors: true,
      about: true,
      policies: true,
      contact: true,
    })
    expect(headerLinks(all).map((l) => l.href)).toEqual(['/التصنيف', '/الفهرس', '/عن-الموسوعة'])
  })
})

describe('Masthead', () => {
  it('has no navigation while no section page exists', () => {
    const html = renderToStaticMarkup(<Masthead links={[]} banner={null} />)
    expect(html).not.toContain('<nav')
    // No menu button (the search field's combobox has `aria-expanded` of its own).
    expect(html).not.toMatch(/<button[^>]*aria-expanded/)
    expect(html).toContain('href="/"')
  })

  it('lists the header sections wide and every section behind a closed menu narrow', () => {
    const html = renderToStaticMarkup(<Masthead links={links} banner={null} />)
    expect(html.match(/<nav /g)).toHaveLength(2)
    expect(html).toMatch(/<button[^>]*aria-expanded="false"/)
    const [wide, menu] = html.split(/(?=<nav [^>]*hidden="")/)
    expect(wide).toContain('شجرة التصنيف')
    expect(wide).not.toContain('السياسة التحريرية')
    expect(menu).toContain('السياسة التحريرية')
  })

  it('shows the banner text as text', () => {
    const html = renderToStaticMarkup(<Masthead links={[]} banner="<b>تنبيه</b>" />)
    expect(html).toContain('&lt;b&gt;تنبيه&lt;/b&gt;')
  })
})

describe('Colophon', () => {
  it('shows only the encyclopedia and the licence when nothing is set', () => {
    const html = renderToStaticMarkup(<Colophon links={[]} settings={empty} />)
    expect(html).not.toContain('footer-pages')
    expect(html).not.toContain('footer-contact')
    expect(html).toContain('rel="license"')
  })

  it('shows the pages, contacts and accounts that are set', () => {
    const html = renderToStaticMarkup(
      <Colophon
        links={links}
        settings={shellSettings({
          contactEmail: 'info@example.org',
          phone: '+966 55 123 4567',
          socials: [{ platform: 'youtube', url: 'https://youtube.com/@example' }],
        })}
      />,
    )
    expect(html).toContain('السياسة التحريرية')
    expect(html).toContain('href="mailto:info@example.org"')
    expect(html).toContain('href="tel:+966551234567"')
    expect(html).toContain('href="https://youtube.com/@example"')
    expect(html).toContain('يوتيوب')
    expect(html).not.toContain('العنوان')
  })
})

describe('ariaCurrent', () => {
  it('marks the section page itself, and pages within it as within', () => {
    expect(ariaCurrent('/%D8%A7%D9%84%D8%AA%D8%B5%D9%86%D9%8A%D9%81/', '/التصنيف')).toBe('page')
    expect(ariaCurrent('/tree/MAK-SCI', '/التصنيف')).toBe('true')
    expect(ariaCurrent('/بحث', '/التصنيف')).toBeUndefined()
  })
})
