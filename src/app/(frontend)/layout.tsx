import type { Metadata, Viewport } from 'next'
import { Amiri, Noto_Sans_Arabic } from 'next/font/google'
import React from 'react'

import { SiteFooter } from '@/components/site/SiteFooter'
import { SiteHeader } from '@/components/site/SiteHeader'
import { readingInitScript } from '@/components/site/reading'
import { THEME_COLORS, themeInitScript } from '@/components/site/theme'
import { ar } from '@/i18n/ar'
import { siteUrl } from '@/lib/siteUrl'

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
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: THEME_COLORS.light },
    { media: '(prefers-color-scheme: dark)', color: THEME_COLORS.dark },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="ar"
      dir="rtl"
      className={`${amiri.variable} ${notoSansArabic.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: `${themeInitScript};${readingInitScript}` }} />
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
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  )
}
