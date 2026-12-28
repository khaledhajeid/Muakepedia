import type { Metadata, Viewport } from 'next'
import { Amiri, Noto_Sans_Arabic } from 'next/font/google'
import React from 'react'

import { InitScript } from '@/components/site/InitScript'
import { SiteFooter } from '@/components/site/SiteFooter'
import { SiteSectionsProvider } from '@/components/site/SectionsContext'
import { SiteHeader } from '@/components/site/SiteHeader'
import { siteSections } from '@/components/site/nav'
import { readingInitScript } from '@/components/site/reading'
import { THEME_COLORS, themeInitScript } from '@/components/site/theme'
import { ar } from '@/i18n/ar'
import { loadSectionContent } from '@/lib/siteSections'
import { siteUrl } from '@/lib/siteUrl'
import { openGraph, RSS_PATH, twitter } from '@/seo/site'

import './styles.css'

// Self-hosted at build time by next/font (no runtime requests to Google).
const amiri = Amiri({
  subsets: ['arabic', 'latin'],
  weight: ['400', '700'],
  display: 'swap',
  variable: '--font-amiri',
})

const notoSansArabic = Noto_Sans_Arabic({
  subsets: ['arabic'],
  display: 'swap',
  variable: '--font-noto-sans-arabic',
})

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: ar.site.name, template: `%s — ${ar.site.name}` },
  description: ar.site.description,
  applicationName: ar.site.name,
  // Card defaults (P5-01): a page without its own title and description is previewed by its
  // <title> and description; one with an image of its own gives it (src/seo/site.ts).
  openGraph: openGraph(),
  twitter: twitter(),
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: THEME_COLORS.light },
    { media: '(prefers-color-scheme: dark)', color: THEME_COLORS.dark },
  ],
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const sections = siteSections(await loadSectionContent()).map((s) => s.href)
  return (
    <html
      lang="ar"
      dir="rtl"
      className={`${amiri.variable} ${notoSansArabic.variable}`}
      suppressHydrationWarning
    >
      <head>
        <InitScript code={`${themeInitScript};${readingInitScript}`} />
        {/* Here, not in `alternates`, which a page's canonical would replace. */}
        <link rel="alternate" type="application/rss+xml" title={ar.site.name} href={RSS_PATH} />
      </head>
      <body className="flex flex-col bg-paper text-ink antialiased">
        <a
          href="#main"
          className="sr-only font-label focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-10 focus:bg-paper focus:px-4 focus:py-2"
        >
          {ar.a11y.skipToContent}
        </a>
        <SiteHeader />
        <main id="main" className="flex-1">
          <SiteSectionsProvider hrefs={sections}>{children}</SiteSectionsProvider>
        </main>
        <SiteFooter />
      </body>
    </html>
  )
}
