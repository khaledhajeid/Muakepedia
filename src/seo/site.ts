import type { Metadata } from 'next'

import { ar } from '@/i18n/ar'
import type { ShellSettings } from '@/lib/siteSettings'
import { siteUrl } from '@/lib/siteUrl'

/*
 * What every public page shares for search engines and link previews (P5-01): absolute
 * addresses, the default card image, the Open Graph and Twitter defaults, and the publisher
 * as structured data.
 */

/** The feed of newly published articles. */
export const RSS_PATH = '/rss.xml'

/** The default card image (1200×630, the mark on the brand colour), for pages without one. */
export const OG_IMAGE = {
  url: '/brand/og.png',
  width: 1200,
  height: 630,
  alt: ar.site.name,
} as const

/** A site path or media URL as an absolute address, non-ASCII percent-encoded. */
export const absoluteUrl = (path: string): string => new URL(path, siteUrl()).href

type Image = { url: string; width?: number | null; height?: number | null; alt?: string | null }

const ogImage = (image: Image) => ({
  url: absoluteUrl(image.url),
  width: image.width ?? undefined,
  height: image.height ?? undefined,
  alt: image.alt ?? undefined,
})

/**
 * Open Graph for a page, over the site's defaults (metadata merges shallowly, so a page that
 * sets its own `openGraph` must carry them). Title and description fall back to the page's.
 */
export function openGraph(
  og: NonNullable<Metadata['openGraph']> & { image?: Image | null } = {},
): NonNullable<Metadata['openGraph']> {
  const { image, ...rest } = og
  return {
    siteName: ar.site.name,
    locale: 'ar_AR',
    type: 'website',
    ...rest,
    images: [ogImage(image ?? OG_IMAGE)],
  } as NonNullable<Metadata['openGraph']>
}

/** The Twitter card: the large image, the page's own when it has one. */
export function twitter(image?: Image | null): NonNullable<Metadata['twitter']> {
  return { card: 'summary_large_image', images: [ogImage(image ?? OG_IMAGE).url] }
}

/** The publisher, as schema.org knows it; its accounts from the site settings. */
export function organizationLd(settings?: Pick<ShellSettings, 'email' | 'socials'>) {
  return {
    '@type': 'Organization',
    '@id': absoluteUrl('/#organization'),
    name: ar.site.publisherName,
    url: siteUrl(),
    logo: absoluteUrl('/brand/mark-brand.png'),
    email: settings?.email ?? undefined,
    sameAs: settings?.socials.length ? settings.socials.map((s) => s.url) : undefined,
  }
}

/** The encyclopedia as a website, with its search for the search box in results. */
export function websiteLd(searchPath: string) {
  return {
    '@type': 'WebSite',
    '@id': absoluteUrl('/#website'),
    name: ar.site.name,
    alternateName: ar.site.latinName,
    url: siteUrl(),
    inLanguage: 'ar',
    publisher: { '@id': absoluteUrl('/#organization') },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${absoluteUrl(searchPath)}?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  }
}

/** A page's place in the tree as schema.org breadcrumbs. */
export function breadcrumbLd(crumbs: readonly { href: string; name: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      item: absoluteUrl(c.href),
    })),
  }
}
