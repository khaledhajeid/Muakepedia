import type { Metadata, Viewport } from 'next'
import React from 'react'

import { Measures } from '@/components/site/Measures'
import { InitScript } from '@/components/site/InitScript'
import { SiteFooter } from '@/components/site/SiteFooter'
import { SiteSectionsProvider } from '@/components/site/SectionsContext'
import { SiteHeader } from '@/components/site/SiteHeader'
import { siteSections } from '@/components/site/nav'
import { readingInitScript } from '@/components/site/reading'
import { THEME_COLORS, themeInitScript } from '@/components/site/theme'
import { PRELOADED_FONTS } from '@/fonts/preload'
import { ar } from '@/i18n/ar'
import { loadSectionContent } from '@/lib/siteSections'
import { siteUrl } from '@/lib/siteUrl'
import { openGraph, RSS_PATH, twitter } from '@/seo/site'

import './styles.css'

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
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        {PRELOADED_FONTS.map((href) => (
          <link
            key={href}
            rel="preload"
            href={href}
            as="font"
            type="font/woff2"
            crossOrigin="anonymous"
          />
        ))}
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
        {/* Focusable, so the skip link takes VoiceOver's cursor along and not only the address. */}
        <main id="main" tabIndex={-1} className="flex-1 outline-none">
          <SiteSectionsProvider hrefs={sections}>{children}</SiteSectionsProvider>
        </main>
        <SiteFooter />
        {/* Readers of the real site only: not previews, tests or local runs. */}
        {process.env.VERCEL_ENV === 'production' && <Measures />}
      </body>
    </html>
  )
}
