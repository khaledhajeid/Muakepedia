import Link from 'next/link'

import { FieldGate } from '@/brand/FieldGate'
import type { HomeDomain } from '@/lib/home'
import { publicPaths } from '@/lib/publicPaths'

/** Gate heights across the row, tallest in the middle (its place in styles.css); a longer list starts over. */
const HEIGHTS = [140, 150, 158, 164, 158, 150, 140]

/**
 * The fields of knowledge as gates on one road (P6-08): each leads to its page in the tree.
 * Before the tree is approved they stand without links.
 */
export function HomeGates({ domains }: { domains: HomeDomain[] }) {
  return (
    <ul role="list" className="mk-gates">
      {domains.map((domain, i) => {
        const inside = (
          <>
            <span className="mk-gates__gate">
              <FieldGate code={domain.code} height={HEIGHTS[i % HEIGHTS.length]} />
            </span>
            <span className="mk-gates__name">{domain.name}</span>
          </>
        )
        return (
          <li key={domain.code} data-code={domain.code}>
            {domain.linked ? (
              <Link href={publicPaths.node(domain.code)} className="mk-gates__way">
                {inside}
              </Link>
            ) : (
              <span className="mk-gates__way">{inside}</span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
