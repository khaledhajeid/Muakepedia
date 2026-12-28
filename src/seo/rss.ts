import { ar } from '@/i18n/ar'

import type { FeedItem } from './entries'

/** Text for XML: the five special characters escaped, control characters XML forbids dropped. */
export const xmlText = (value: string): string =>
  value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

/** RSS 2.0's dates are RFC 822 (`Tue, 29 Dec 2026 09:00:00 GMT`). */
const rfc822 = (iso: string) => new Date(iso).toUTCString()

/**
 * The feed of newly published articles (P5-01; PLAN §9): RSS 2.0 in Arabic, each item linked
 * to the article's address and identified by its permanent link by code.
 */
export function rssFeed({
  site,
  self,
  items,
}: {
  /** The site's home, absolute. */
  site: string
  /** The feed's own address, absolute. */
  self: string
  items: FeedItem[]
}): string {
  const latest = items[0]?.publishedAt
  const entries = items.map((item) =>
    [
      '    <item>',
      `      <title>${xmlText(item.title)}</title>`,
      `      <link>${xmlText(item.url)}</link>`,
      `      <guid isPermaLink="true">${xmlText(item.guid)}</guid>`,
      `      <pubDate>${rfc822(item.publishedAt)}</pubDate>`,
      ...item.authors.map((name) => `      <dc:creator>${xmlText(name)}</dc:creator>`),
      ...(item.summary ? [`      <description>${xmlText(item.summary)}</description>`] : []),
      '    </item>',
    ].join('\n'),
  )
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">',
    '  <channel>',
    `    <title>${xmlText(ar.site.name)}</title>`,
    `    <link>${xmlText(site)}</link>`,
    `    <description>${xmlText(ar.site.description)}</description>`,
    '    <language>ar</language>',
    `    <atom:link href="${xmlText(self)}" rel="self" type="application/rss+xml"/>`,
    ...(latest ? [`    <lastBuildDate>${rfc822(latest)}</lastBuildDate>`] : []),
    ...entries,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n')
}
