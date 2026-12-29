import Link from 'next/link'
import type { ReactNode } from 'react'

import { NewsletterForm } from '@/components/newsletter/NewsletterForm'
import { newsletterSiteKey } from '@/feedback/config'
import { ar } from '@/i18n/ar'
import { subscribeNewsletter } from '@/newsletter/action'
import { loadSectionContent } from '@/lib/siteSections'
import { loadShellSettings } from '@/lib/loadSiteSettings'
import type { ShellSettings } from '@/lib/siteSettings'
import { RSS_PATH } from '@/seo/site'

import { type NavLink, siteSections } from './nav'

const LICENCE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/deed.ar'
const platforms = ar.sitePages.settings.platforms
const f = ar.footer

/** A footer column: a rubricated title over its entries. */
function Column({ title, id, children }: { title: string; id: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="text-lg font-bold text-rubric">
        {title}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  )
}

/**
 * The colophon: the encyclopedia and its publisher, with the newsletter's sign-up beneath once
 * it can be sent (P4-05); the site's pages; the official contacts and accounts (site
 * settings); then the licence line. Only what exists and is set shows.
 */
export function Colophon({
  links,
  settings,
  newsletter,
  feed = false,
}: {
  links: readonly NavLink[]
  settings: ShellSettings
  /** Turnstile's site key while the newsletter is open; no sign-up without it. */
  newsletter?: string
  /** The feed's link, once it has an article to carry. */
  feed?: boolean
}) {
  const { email, phone, address, socials } = settings
  const hasContact = Boolean(email || phone || address || socials.length)
  return (
    <footer className="print:hidden mt-24 border-t border-rule">
      <div className="mx-auto grid max-w-page gap-x-12 gap-y-10 px-5 pt-10 pb-8 sm:px-8 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <p className="text-xl font-bold text-rubric">{ar.site.name}</p>
          <p className="mt-2 max-w-sm font-label text-sm leading-relaxed text-ink-muted">
            {ar.site.description}
          </p>
          <p className="mt-2 font-label text-sm text-ink-muted">{ar.site.publisher}</p>
          {newsletter && (
            <section aria-labelledby="footer-newsletter" className="mk-footer-signup mt-8">
              <h2 id="footer-newsletter" className="text-lg font-bold text-rubric">
                {ar.newsletter.heading}
              </h2>
              <p className="mt-1 mb-3 font-label text-sm text-ink-muted">{ar.newsletter.pitch}</p>
              <NewsletterForm send={subscribeNewsletter} siteKey={newsletter} />
            </section>
          )}
        </div>

        {links.length > 0 && (
          <Column title={f.pages} id="footer-pages">
            <nav aria-label={ar.nav.footer}>
              <ul role="list">
                {links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="inline-flex min-h-11 items-center md:min-h-9 font-label text-sm text-ink no-underline hover:text-rubric"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </Column>
        )}

        {hasContact && (
          <Column title={f.contact} id="footer-contact">
            <dl className="font-label text-sm">
              {email && (
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <dt className="text-ink-muted">{f.email}</dt>
                  <dd>
                    <a
                      href={`mailto:${email}`}
                      lang="en"
                      dir="ltr"
                      className="inline-flex min-h-11 items-center md:min-h-9"
                    >
                      {email}
                    </a>
                  </dd>
                </div>
              )}
              {phone && (
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <dt className="text-ink-muted">{f.phone}</dt>
                  <dd>
                    <a
                      href={phone.href}
                      lang="en"
                      dir="ltr"
                      className="inline-flex min-h-11 items-center md:min-h-9 tabular-nums"
                    >
                      {phone.display}
                    </a>
                  </dd>
                </div>
              )}
              {address && (
                <div className="flex flex-wrap items-baseline gap-x-3 py-2">
                  <dt className="text-ink-muted">{f.address}</dt>
                  <dd className="whitespace-pre-line text-ink">{address}</dd>
                </div>
              )}
            </dl>
            {socials.length > 0 && (
              <div className="mt-3 border-t border-rule pt-3">
                <h3 className="sr-only">{f.socials}</h3>
                <ul role="list" className="flex flex-wrap gap-x-4 font-label text-sm">
                  {socials.map((s) => (
                    <li key={`${s.platform}-${s.url}`}>
                      <a
                        href={s.url}
                        rel="me noopener noreferrer"
                        className="inline-flex min-h-11 items-center md:min-h-9"
                      >
                        {platforms[s.platform]}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Column>
        )}
      </div>
      <div className="mx-auto max-w-page px-5 sm:px-8">
        <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 border-t border-rule py-5 font-label text-sm text-ink-muted">
          <p>
            {f.licence}{' '}
            <a href={LICENCE_URL} rel="license" lang="en" dir="ltr">
              CC BY-SA 4.0
            </a>
          </p>
          <p className="flex flex-wrap items-baseline gap-x-6">
            {feed && (
              <a
                href={RSS_PATH}
                type="application/rss+xml"
                className="inline-flex min-h-11 items-center md:min-h-9"
              >
                {f.rss}
              </a>
            )}
            <span lang="en" dir="ltr">
              {ar.site.latinName}
            </span>
          </p>
        </div>
      </div>
    </footer>
  )
}

export async function SiteFooter() {
  const [settings, content] = await Promise.all([loadShellSettings(), loadSectionContent()])
  return (
    <Colophon
      links={siteSections(content)}
      settings={settings}
      newsletter={newsletterSiteKey()}
      feed={content.articles}
    />
  )
}
