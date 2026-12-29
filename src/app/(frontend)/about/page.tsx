import config from '@payload-config'
import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { getPayload } from 'payload'
import { cache } from 'react'

import { ArticleBody, bodyContext, Footnotes, hasText } from '@/components/body/render'
import { EmptyNotice, Section } from '@/components/site/entries'
import { ABOUT_PATH } from '@/components/site/nav'
import { ar } from '@/i18n/ar'
import { type AboutPage as About, loadAboutPage, type TeamCard } from '@/lib/aboutPage'

import '../article.css'

const t = ar.aboutPage

// Cached, and rebuilt on the next visit after a publish (src/lib/revalidate.ts); hourly at the
// latest.
export const revalidate = 3600

const load = cache(async (): Promise<About> => loadAboutPage(await getPayload({ config })))

export async function generateMetadata(): Promise<Metadata> {
  const page = await load()
  return {
    title: page.title,
    description: page.intro ?? t.description,
    alternates: { canonical: ABOUT_PATH },
  }
}

/** Text as written: one paragraph per line the editor kept apart. */
const paragraphs = (text: string | null) =>
  (text ?? '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)

/**
 * About the encyclopedia (P3-16; docs/PLAN.md §3.6): the title block, the text in the reading
 * measure (rendered like an article body), then the team by section. A member is an entry
 * ruled off from the next, never a card: the portrait when there is an approved one, the
 * name (linked to their author page when they have one), the role and the bio. No email
 * is on the page; writing to a member goes through the contact page (a link under the bio
 * once its form is open, for members who agreed to messages).
 */
export default async function AboutPage() {
  const page = await load()
  const ctx = page.body ? bodyContext(page.body, page.bodyData) : null

  return (
    <div className="mx-auto max-w-page px-5 pb-8 sm:px-8">
      <header className="mx-auto max-w-measure pt-16 pb-10 text-center sm:pt-20">
        <h1 className="text-4xl leading-tight font-bold text-balance text-rubric">{page.title}</h1>
        {page.intro && <p className="mt-6 text-xl leading-loose text-balance">{page.intro}</p>}
      </header>

      {!page.intro && !hasText(page.body) && page.team.length === 0 && (
        <div className="pb-12">
          <EmptyNotice>{ar.aboutPage.pending}</EmptyNotice>
        </div>
      )}

      {ctx && hasText(page.body) && (
        <div className="mx-auto max-w-measure">
          <ArticleBody state={page.body} ctx={ctx} />
          <Footnotes state={page.body} ctx={ctx} />
        </div>
      )}

      {page.team.length > 0 && (
        <Section id="team" title={page.teamHeading} size="md">
          {paragraphs(page.teamIntro).map((line, i) => (
            <p key={i} className="mt-4 max-w-measure text-lg leading-loose">
              {line}
            </p>
          ))}
          {page.team.map((section) => (
            <section
              key={section.group}
              aria-labelledby={`team-${section.group}`}
              className="mt-12"
            >
              <h3
                id={`team-${section.group}`}
                className="border-b border-rule-strong pb-2 text-xl font-bold text-rubric"
              >
                {section.title}
              </h3>
              <ul role="list" className="grid gap-x-10 sm:grid-cols-2">
                {section.members.map((m) => (
                  <Member key={m.id} member={m} />
                ))}
              </ul>
            </section>
          ))}
        </Section>
      )}
    </div>
  )
}

function Member({ member }: { member: TeamCard }) {
  return (
    <li className="flex items-start gap-5 border-b border-rule py-6">
      {member.photo && (
        <Image
          src={member.photo.url}
          alt={member.photo.alt}
          width={member.photo.width}
          height={member.photo.height}
          sizes="5rem"
          className="aspect-[4/5] w-20 shrink-0 object-cover"
        />
      )}
      <div className="min-w-0">
        <h4 className="text-xl leading-snug font-normal">
          {member.authorHref ? (
            <Link
              href={member.authorHref}
              className="text-ink no-underline hover:text-rubric hover:underline"
            >
              {member.name}
            </Link>
          ) : (
            member.name
          )}
        </h4>
        {member.role && <p className="mt-1 font-label text-sm text-ink-muted">{member.role}</p>}
        {paragraphs(member.bio).map((line, i) => (
          <p key={i} className="mt-3 text-base leading-relaxed">
            {line}
          </p>
        ))}
        {member.contactHref && (
          <Link
            href={member.contactHref}
            aria-label={ar.contactPage.writeToLabel(member.name)}
            className="mt-2 inline-flex min-h-11 items-center font-label text-sm text-rubric no-underline hover:underline md:min-h-9"
          >
            {ar.contactPage.writeTo}
          </Link>
        )}
      </div>
    </li>
  )
}
