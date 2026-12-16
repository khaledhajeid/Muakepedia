import config from '@payload-config'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, permanentRedirect } from 'next/navigation'
import { getPayload } from 'payload'
import { cache, type ReactNode } from 'react'

import { ArticleList, Section } from '@/components/site/entries'
import { TREE_PATH } from '@/components/site/nav'
import { NodeRow } from '@/components/tree/NodeRow'
import { displayVersion } from '@/editorial/versions'
import { ar } from '@/i18n/ar'
import { loadNodePage } from '@/lib/nodePage'
import { publicPaths } from '@/lib/publicPaths'
import { resolveNodeCode } from '@/lib/redirects'
import { siteUrl } from '@/lib/siteUrl'
import type { PageLink } from '@/tree/public'

const t = ar.nodePage

// Built on first visit, then rebuilt every five minutes until on-demand revalidation lands
// (P3-20). A merged node's code redirects to the node it was merged into.
export const revalidate = 300

export async function generateStaticParams() {
  return []
}

type Params = { params: Promise<{ code: string }> }

const load = cache(async (code: string) => {
  const payload = await getPayload({ config })
  const resolved = await resolveNodeCode(payload, code)
  if (resolved.kind === 'redirect') return { kind: 'redirect' as const, to: resolved.to }
  if (resolved.kind !== 'node') return null
  const page = await loadNodePage(payload, resolved.id)
  return page ? { kind: 'page' as const, page } : null
})

/** Text as written: one paragraph per line the editor kept apart. */
const paragraphs = (text: string | null) =>
  (text ?? '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const found = await load((await params).code)
  if (found?.kind !== 'page') return {}
  const { node } = found.page
  return {
    title: node.nameAr,
    description: paragraphs(node.definition)[0] ?? paragraphs(node.scope)[0],
    alternates: { canonical: publicPaths.node(node.code) },
    // An archived node's page stays for the links that point to it, out of search engines.
    robots: node.archived ? { index: false } : undefined,
  }
}

const crumbChevron = (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    className="size-3.5 shrink-0"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="m15 6-6 6 6 6" />
  </svg>
)

/** A part of the card: a small rubric heading over the short apparatus rule. */
function Part({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-10">
      <hr className="mb-3 w-24 border-0 border-t border-rule-strong" />
      <h2 id={id} className="text-xl font-bold text-rubric">
        {title}
      </h2>
      {children}
    </section>
  )
}

function Items({ items }: { items: string[] }) {
  return (
    <ul className="mt-2">
      {items.map((item, i) => (
        <li key={i} className="border-b border-rule py-2 text-lg leading-relaxed">
          {item}
        </li>
      ))}
    </ul>
  )
}

/** Knowledge links as rows: the node's name and its note, then the link's type and code. */
function Links({ links }: { links: PageLink[] }) {
  return (
    <ul className="mt-6">
      {links.map(({ node, type, note }) => (
        <li
          key={`${type}-${node.id}`}
          className="flex flex-col gap-y-1 border-b border-rule py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-x-4"
        >
          <span className="min-w-0">
            <Link
              href={publicPaths.node(node.code)}
              className="text-xl text-ink no-underline hover:text-rubric-hover hover:underline"
            >
              {node.nameAr}
            </Link>
            {note && <span className="mt-1 block text-base text-ink-muted">{note}</span>}
          </span>
          <span className="flex shrink-0 items-baseline gap-x-4 font-label text-sm text-ink-muted">
            <span>{ar.tree.linkTypes[type]}</span>
            <span lang="en" dir="ltr" className="text-xs tracking-[0.08em] tabular-nums">
              {node.code}
            </span>
          </span>
        </li>
      ))}
    </ul>
  )
}

/**
 * A classification node's page (P3-04; methodology §4, §12): its card — names, definition,
 * scope, what it includes and leaves out — where it sits in the tree, its branches, its
 * knowledge links and its articles. An archived node keeps its page so links to it hold.
 */
export default async function NodePage({ params }: Params) {
  const found = await load((await params).code)
  if (!found) notFound()
  if (found.kind === 'redirect') permanentRedirect(found.to)

  const { node, trail, children, count, links, linkedFrom, articles, related } = found.page
  const url = new URL(publicPaths.node(node.code), siteUrl()).href
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'DefinedTerm',
    '@id': url,
    url,
    name: node.nameAr,
    alternateName: [node.nameEn, ...node.synonyms, ...node.alternatesEn],
    termCode: node.code,
    inLanguage: 'ar',
    description: node.definition ?? undefined,
    inDefinedTermSet: {
      '@type': 'DefinedTermSet',
      name: ar.treePage.title,
      url: new URL(TREE_PATH, siteUrl()).href,
    },
  }
  const names = node.synonyms.length > 0 || node.alternatesEn.length > 0
  const card =
    node.definition || node.scope || names || node.includes.length > 0 || node.excludes.length > 0

  return (
    <div className="mx-auto max-w-page px-5 sm:px-8">
      <script
        type="application/ld+json"
        // Escaped so no value can close the script element.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <header className="mx-auto max-w-measure pt-12 pb-10 text-center sm:pt-16">
        <nav aria-label={t.trail}>
          <ol className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 font-label text-sm text-ink-muted">
            {[
              { href: TREE_PATH, name: ar.treePage.nav },
              ...trail.map((n) => ({ href: publicPaths.node(n.code), name: n.nameAr })),
            ].map((crumb, i) => (
              <li key={crumb.href} className="flex items-center gap-x-2">
                {i > 0 && crumbChevron}
                <Link
                  href={crumb.href}
                  className="inline-flex min-h-6 items-center text-ink-muted hover:text-rubric"
                >
                  {crumb.name}
                </Link>
              </li>
            ))}
          </ol>
        </nav>
        <h1 className="mt-8 text-4xl leading-tight font-bold text-balance text-rubric">
          {node.nameAr}
        </h1>
        <p lang="en" dir="ltr" className="mt-2 text-base tracking-[0.04em] text-ink-muted">
          {node.nameEn}
        </p>
        <p className="mt-6 flex flex-wrap justify-center gap-x-4 gap-y-1 border-y border-rule py-2 font-label text-sm text-ink-muted">
          <span>{t.levels[node.level]}</span>
          <span lang="en" dir="ltr" className="text-xs tracking-[0.08em] tabular-nums">
            {node.code}
          </span>
          {node.treeVersion && <span>{t.release(displayVersion(node.treeVersion))}</span>}
          {count > 0 && <span>{ar.counts.articles(count)}</span>}
        </p>
        {node.archived && (
          <p className="mt-6 border-b border-rule-strong pb-4 text-lg leading-loose" role="note">
            {t.archived}
          </p>
        )}
      </header>

      {card && (
        <div className="mx-auto max-w-measure">
          {node.definition && (
            <Part id="definition" title={t.definition}>
              {paragraphs(node.definition).map((line, i) => (
                <p key={i} className="mt-3 text-xl leading-loose">
                  {line}
                </p>
              ))}
              {node.definitionSource && (
                <p className="mt-2 text-base leading-relaxed text-ink-muted">
                  <span className="font-label text-sm">{t.source}: </span>
                  {/* A Latin-script source keeps its own direction for its punctuation. */}
                  <bdi>{node.definitionSource}</bdi>
                </p>
              )}
            </Part>
          )}

          {names && (
            <dl className="mt-8 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 border-t border-rule pt-4">
              {node.synonyms.length > 0 && (
                <>
                  <dt className="font-label text-sm leading-8 text-ink-muted">{t.synonyms}</dt>
                  <dd className="text-lg">{node.synonyms.join('، ')}</dd>
                </>
              )}
              {node.alternatesEn.length > 0 && (
                <>
                  <dt className="font-label text-sm leading-8 text-ink-muted">{t.alternatesEn}</dt>
                  <dd className="text-lg">
                    <span lang="en" dir="ltr">
                      {node.alternatesEn.join(', ')}
                    </span>
                  </dd>
                </>
              )}
            </dl>
          )}

          {node.scope && (
            <Part id="scope" title={t.scope}>
              {paragraphs(node.scope).map((line, i) => (
                <p key={i} className="mt-3 text-lg leading-loose">
                  {line}
                </p>
              ))}
            </Part>
          )}

          {node.includes.length > 0 && (
            <Part id="includes" title={t.includes}>
              <Items items={node.includes} />
            </Part>
          )}
          {node.excludes.length > 0 && (
            <Part id="excludes" title={t.excludes}>
              <Items items={node.excludes} />
            </Part>
          )}
        </div>
      )}

      <div className="mt-20 flex flex-col">
        {children.length > 0 && (
          <Section
            id="children-heading"
            size="md"
            title={t.children}
            note={ar.counts.nodes(children.length)}
          >
            <ul className="mt-4">
              {children.map((child) => (
                <li key={child.id} className="flex border-b border-rule py-3">
                  <NodeRow node={child} />
                </li>
              ))}
            </ul>
          </Section>
        )}

        {links.length > 0 && (
          <Section id="links-heading" size="md" title={t.links} note={t.linksNote}>
            <Links links={links} />
          </Section>
        )}
        {linkedFrom.length > 0 && (
          <Section id="linked-from-heading" size="md" title={t.linkedFrom}>
            <Links links={linkedFrom} />
          </Section>
        )}

        {articles.length > 0 && (
          <Section
            id="articles-heading"
            size="md"
            title={t.articles}
            note={`${ar.counts.articles(articles.length)} ${t.articlesNote}`}
          >
            <ArticleList articles={articles} ordered />
          </Section>
        )}
        {related.length > 0 && (
          <Section id="related-heading" size="md" title={t.related} note={t.relatedNote}>
            <ArticleList articles={related} ordered />
          </Section>
        )}

        {node.sources.length > 0 && (
          <Section id="sources-heading" size="md" title={t.sources}>
            <ul className="mt-4 max-w-measure">
              {node.sources.map((source, i) => (
                <li
                  key={i}
                  className="py-1 ps-6 -indent-6 text-base leading-loose [overflow-wrap:anywhere]"
                >
                  <bdi>{source}</bdi>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </div>
  )
}
