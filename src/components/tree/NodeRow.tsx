import Link from 'next/link'

import { ar } from '@/i18n/site'
import { publicPaths } from '@/lib/publicPaths'
import type { PublicNode } from '@/tree/public'

/**
 * A node's entry: its Arabic name (rubric bold for a domain) linked to the node's page, then
 * at the end its article count and code.
 */
export function NodeRow({ node, context }: { node: PublicNode; context?: string }) {
  const domain = node.level === 'L1'
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-y-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-x-4">
      <span className="min-w-0">
        <Link
          href={publicPaths.node(node.code)}
          className={`no-underline hover:text-rubric-hover hover:underline ${domain ? 'text-2xl font-bold text-rubric' : 'text-xl text-ink'}`}
        >
          {node.nameAr}
        </Link>
        {context && (
          <span className="block font-label text-sm text-ink-muted">
            {ar.treePage.within} {context}
          </span>
        )}
      </span>
      <span className="flex shrink-0 items-baseline gap-x-4 font-label text-sm text-ink-muted">
        {node.count > 0 && <span>{ar.counts.articles(node.count)}</span>}
        <span lang="en" dir="ltr" className="text-xs tracking-[0.08em] tabular-nums">
          {node.code}
        </span>
      </span>
    </span>
  )
}
