import config from '@payload-config'
import type { Metadata } from 'next'
import { getPayload } from 'payload'

import { TreeExplorer } from '@/components/tree/TreeExplorer'
import { NodeRow } from '@/components/tree/NodeRow'
import { displayVersion } from '@/editorial/versions'
import { TREE_PATH } from '@/components/site/nav'
import { ar } from '@/i18n/ar'
import { loadPublicTree } from '@/lib/publicTree'
import type { TreeBranch } from '@/tree/public'

const t = ar.treePage

export const metadata: Metadata = {
  title: t.title,
  description: t.intro,
  alternates: { canonical: TREE_PATH },
}

// Cached, and rebuilt on the next visit after a publish (src/lib/revalidate.ts); hourly at the
// latest.
export const revalidate = 3600

const chevron = (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    className="mk-chevron size-4 shrink-0 transition-transform duration-200"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="m15 6-6 6 6 6" />
  </svg>
)

/**
 * One branch: its row, with the name linking to the node's page, and for a node with
 * branches a disclosure (native `<details>`, so Tab, Enter and Space work and the browser's
 * find-in-page opens it). The disclosure's summary is the chevron alone, set in the row's
 * leading space: a link inside a summary would nest one control in another. Its hit area
 * reaches 44px into the margin on the start side, clear of the name (P3-21). Domains start
 * open.
 */
function Branch({ branch }: { branch: TreeBranch }) {
  const domain = branch.level === 'L1'
  const row = (
    <div
      className={`flex items-baseline gap-2 border-b py-3 ${domain && branch.children.length ? 'border-rule-strong' : 'border-rule'}`}
    >
      <span className="size-4 shrink-0" aria-hidden="true" />
      <NodeRow node={branch} />
    </div>
  )
  if (!branch.children.length) return <li>{row}</li>
  return (
    <li className="relative">
      {row}
      <details open={domain} className="group/branch">
        <summary
          aria-label={t.toggle(branch.nameAr)}
          className={`absolute top-3 -start-1.5 flex w-7 cursor-pointer list-none items-center justify-center text-ink-muted marker:hidden before:absolute before:-start-3.5 before:-end-0.5 before:-inset-y-2 before:content-[''] hover:text-rubric [&::-webkit-details-marker]:hidden ${domain ? 'h-8' : 'h-7'}`}
        >
          {chevron}
        </summary>
        <ul role="list" className="ms-2 border-s border-rule ps-4 sm:ms-3 sm:ps-6">
          {branch.children.map((child) => (
            <Branch key={child.id} branch={child} />
          ))}
        </ul>
      </details>
    </li>
  )
}

export default async function TreePage() {
  const { tree, nodes, version } = await loadPublicTree(await getPayload({ config }))

  return (
    <div className="mx-auto max-w-page px-5 sm:px-8">
      <header className="mx-auto max-w-measure pt-16 pb-10 text-center sm:pt-20">
        <h1 className="text-4xl leading-tight font-bold text-rubric">{t.title}</h1>
        <p className="mt-6 text-lg leading-loose text-balance">
          {t.intro}
          {nodes.some((n) => n.count > 0) && ` ${t.introCounts}`}
        </p>
        {version && (
          <p className="mt-6 border-y border-rule py-2 font-label text-sm text-ink-muted">
            {t.summary(
              displayVersion(version),
              ar.counts.domains(tree.length),
              ar.counts.nodes(nodes.length),
            )}
          </p>
        )}
      </header>

      <div className="mx-auto max-w-4xl">
        {tree.length ? (
          <TreeExplorer nodes={nodes}>
            <ul role="list" aria-label={t.treeLabel}>
              {tree.map((branch) => (
                <Branch key={branch.id} branch={branch} />
              ))}
            </ul>
          </TreeExplorer>
        ) : (
          <p className="mx-auto max-w-measure border-t border-rule-strong pt-6 text-center text-lg">
            {t.pending}
          </p>
        )}
      </div>
    </div>
  )
}
