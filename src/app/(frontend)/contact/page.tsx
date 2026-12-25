import config from '@payload-config'
import type { Metadata } from 'next'
import { getPayload } from 'payload'

import { ContactForm } from '@/components/contact/ContactForm'
import { EmptyNotice, Section } from '@/components/site/entries'
import { CONTACT_PATH } from '@/components/site/nav'
import { ar } from '@/i18n/ar'
import { CONTACT_OPEN, type SendContact } from '@/lib/contact'
import { loadRecipients } from '@/lib/contactPage'
import { loadShellSettings } from '@/lib/loadSiteSettings'

import '../article.css'

const t = ar.contactPage
const platforms = ar.sitePages.settings.platforms

// The channels come from the cached site settings (refreshed when the global is saved); the
// recipients change with the team. Rebuilt on the next visit after a change
// (src/lib/revalidate.ts); hourly at the latest.
export const revalidate = 3600

export const metadata: Metadata = {
  title: t.title,
  description: t.description,
  alternates: { canonical: CONTACT_PATH },
}

/** The sender of the form, which P4-03 provides; until then there is none and no form. */
const sender = (): SendContact | null => null

/**
 * Contact (P3-18; docs/PLAN.md §3.6): the official channels from the site settings (email,
 * phone, address, accounts), each only when set, then the form to the editorial office or a
 * member who agreed to messages, once it can be sent (`CONTACT_OPEN`, P4-03).
 */
export default async function ContactPage() {
  const send = CONTACT_OPEN ? sender() : null
  const [settings, recipients] = await Promise.all([
    loadShellSettings(),
    send ? loadRecipients(await getPayload({ config })) : Promise.resolve([]),
  ])
  const { email, phone, address, socials } = settings
  const hasChannel = Boolean(email || phone || address || socials.length)

  return (
    <div className="mx-auto max-w-page px-5 pb-8 sm:px-8">
      <header className="mx-auto max-w-measure pt-16 pb-6 text-center sm:pt-20">
        <h1 className="text-4xl leading-tight font-bold text-balance text-rubric">{t.title}</h1>
        <p className="mt-6 text-xl leading-loose text-balance">
          {hasChannel ? t.intro : t.introPending}
        </p>
      </header>

      {!hasChannel && (
        <div className="pt-4 pb-12">
          <EmptyNotice>{t.noChannels}</EmptyNotice>
        </div>
      )}

      {hasChannel && (
        <Section id="channels" title={t.channels} size="md">
          <dl className="mt-2 max-w-measure">
            {email && (
              <Channel term={t.email}>
                <a
                  href={`mailto:${email}`}
                  lang="en"
                  dir="ltr"
                  className="inline-flex min-h-11 items-center font-label text-lg"
                >
                  {email}
                </a>
              </Channel>
            )}
            {phone && (
              <Channel term={t.phone}>
                <a
                  href={phone.href}
                  lang="en"
                  dir="ltr"
                  className="inline-flex min-h-11 items-center font-label text-lg tabular-nums"
                >
                  {phone.display}
                </a>
              </Channel>
            )}
            {address && (
              <Channel term={t.address}>
                <span className="whitespace-pre-line">{address}</span>
              </Channel>
            )}
            {socials.length > 0 && (
              <Channel term={t.socials}>
                <ul className="flex flex-wrap gap-x-6">
                  {socials.map((s) => (
                    <li key={`${s.platform}-${s.url}`}>
                      <a
                        href={s.url}
                        rel="me noopener noreferrer"
                        className="inline-flex min-h-11 items-center"
                      >
                        {platforms[s.platform]}
                      </a>
                    </li>
                  ))}
                </ul>
              </Channel>
            )}
          </dl>
        </Section>
      )}

      {send && (
        <Section id="write" title={t.write} note={t.writeNote} size="md">
          <ContactForm recipients={recipients} send={send} />
        </Section>
      )}
    </div>
  )
}

/** One channel: its name in the label face, the value in Amiri at reading size, a hairline below. */
function Channel({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-8 gap-y-1 border-b border-rule py-4 sm:grid-cols-[9rem_minmax(0,1fr)] sm:items-baseline">
      <dt className="font-label text-sm text-ink-muted">{term}</dt>
      <dd className="text-xl leading-relaxed">{children}</dd>
    </div>
  )
}
