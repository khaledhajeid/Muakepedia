import type { Metadata } from 'next'

import { NewsletterDecision } from '@/components/newsletter/NewsletterDecision'
import { NewsletterForm } from '@/components/newsletter/NewsletterForm'
import { NEWSLETTER_PATH } from '@/components/site/nav'
import { newsletterSiteKey } from '@/feedback/config'
import { ar } from '@/i18n/ar'
import { confirmNewsletter, subscribeNewsletter, unsubscribeNewsletter } from '@/newsletter/action'
import { tokenId } from '@/newsletter/tokens'

const t = ar.newsletter

type Search = Promise<Record<string, string | string[] | undefined>>

/** The link an email led here with, if any: `?confirm=<token>` or `?unsubscribe=<token>`. */
async function linkOf(searchParams: Search) {
  const params = await searchParams
  for (const kind of ['confirm', 'unsubscribe'] as const) {
    const value = params[kind]
    if (typeof value === 'string') return { kind, token: value }
  }
  return null
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Search
}): Promise<Metadata> {
  const link = await linkOf(searchParams)
  return {
    title: link ? (link.kind === 'confirm' ? t.confirmTitle : t.unsubscribeTitle) : t.title,
    description: t.description,
    alternates: { canonical: NEWSLETTER_PATH },
    // A page opened from an email's link carries its token: kept out of search engines and
    // out of any Referer header.
    ...(link && { robots: { index: false, follow: false }, referrer: 'no-referrer' as const }),
  }
}

/**
 * The newsletter (P4-05): what it is and the sign-up; or, opened from an email's link, the
 * button that confirms the address or takes it off the list.
 */
export default async function NewsletterPage({ searchParams }: { searchParams: Search }) {
  const link = await linkOf(searchParams)
  const siteKey = newsletterSiteKey()

  if (link) {
    return (
      <div className="mx-auto max-w-page px-5 pb-16 sm:px-8">
        <header className="mx-auto max-w-measure pt-16 pb-8 text-center sm:pt-20">
          <h1 className="text-4xl leading-tight font-bold text-balance text-rubric">
            {link.kind === 'confirm' ? t.confirmTitle : t.unsubscribeTitle}
          </h1>
        </header>
        {tokenId(link.token) === null ? (
          <p role="status" className="mk-decision__done">
            {t.linkInvalid}
          </p>
        ) : (
          <NewsletterDecision
            kind={link.kind}
            token={link.token}
            action={link.kind === 'confirm' ? confirmNewsletter : unsubscribeNewsletter}
          />
        )}
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-page px-5 pb-16 sm:px-8">
      <header className="mx-auto max-w-measure pt-16 pb-8 text-center sm:pt-20">
        <h1 className="text-4xl leading-tight font-bold text-balance text-rubric">{t.title}</h1>
        <p className="mt-6 text-xl leading-loose text-balance">{t.intro}</p>
      </header>
      <div className="mx-auto flex max-w-measure justify-center border-t border-rule pt-8">
        {siteKey ? (
          <div className="w-full max-w-md" data-newsletter-main>
            <NewsletterForm send={subscribeNewsletter} siteKey={siteKey} hint />
          </div>
        ) : (
          <p className="font-label text-base text-ink-muted">{t.closed}</p>
        )}
      </div>
    </div>
  )
}
