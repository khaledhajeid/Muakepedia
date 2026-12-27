import config from '@payload-config'
import { getPayload } from 'payload'
import { cache } from 'react'

import { hasText } from '@/components/body/render'
import type { SectionContent } from '@/components/site/nav'
import { contactSiteKey } from '@/feedback/config'

import { loadTeam } from './aboutPage'
import { loadAuthorIndex } from './authorPage'
import { loadShellSettings } from './loadSiteSettings'
import { loadPoliciesHub } from './policyPages'
import { PUBLIC_ARTICLES } from './publicArticles'

const visitor = { overrideAccess: false as const }

/**
 * What the site has to show in each section, read as a visitor (P3-21). A section is
 * listed only when its page has something on it: the A–Z index once an article is public,
 * the authors once one credits a listed author, about once it has text or a team, the
 * policies once a document or a selection summary is published, contact once an official
 * channel is set or its form is open (P4-03). Once per request (masthead, footer and not-found page share it). Cached
 * pages recompute it when they are rebuilt, which every publish triggers (P3-20).
 */
export const loadSectionContent = cache(async (): Promise<SectionContent> => {
  const payload = await getPayload({ config })
  const [articles, authors, about, team, policies, settings] = await Promise.all([
    payload.count({ collection: 'articles', where: PUBLIC_ARTICLES, ...visitor }),
    // The authors page's own list, so the link and the page never disagree.
    loadAuthorIndex(payload),
    payload.findGlobal({ slug: 'about', depth: 0, ...visitor }),
    loadTeam(payload),
    loadPoliciesHub(payload),
    loadShellSettings(),
  ])
  return {
    articles: articles.totalDocs > 0,
    authors: authors.length > 0,
    about: Boolean(about.intro?.trim()) || hasText(about.body ?? null) || team.length > 0,
    policies: policies.documents.length > 0 || policies.selections.length > 0,
    contact:
      Boolean(settings.email || settings.phone || settings.address || settings.socials.length) ||
      Boolean(contactSiteKey()),
  }
})
