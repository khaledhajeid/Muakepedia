import config from '@payload-config'
import type { Metadata } from 'next'
import { getPayload } from 'payload'

import { TreeExplorer } from '@/components/tree/TreeExplorer'
import { NodeRow } from '@/components/tree/NodeRow'
import { displayVersion } from '@/editorial/versions'
import { ar } from '@/i18n/ar'
import { loadPublicTree } from '@/lib/publicTree'
import type { TreeBranch } from '@/tree/public'

const t = ar.treePage

export const metadata: Metadata = {
  title: t.title,
  description: t.intro,
}

// New approvals and publications appear within five minutes until on-demand revalidation
// lands (P3-20).
export const revalidate = 300

const chevron = (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    className="mk-chevron size-4 shrink-0 text-ink-muted transition-transform duration-200"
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
 * One branch: a disclosure (native `<details>`, so Tab, Enter and Space work and the
 * browser's find-in-page opens it) or, for a leaf, a plain row. Domains start open.
 */
function Branch({ branch }: { branch: TreeBranch }) {
  const domain = branch.level === 'L1'
  if (!branch.children.length)
    return (
      <li>
        <div className="flex items-baseline gap-2 border-b border-rule py-3">
          <span className="size-4 shrink-0" aria-hidden="true" />
          <NodeRow node={branch} />
        </div>
      </li>
    )
  return (
    <li>
      <details open={domain} className="group/branch">
        <summary
          className={`flex cursor-pointer list-none items-baseline gap-2 border-b py-3 marker:hidden [&::-webkit-details-marker]:hidden ${domain ? 'border-rule-strong' : 'border-rule'}`}
        >
          {chevron}
          <NodeRow node={branch} />
        </summary>
        <ul className="ms-2 border-s border-rule ps-4 sm:ms-3 sm:ps-6">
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
        <p className="mt-6 text-lg leading-loose text-balance">{t.intro}</p>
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
            <ul aria-label={t.treeLabel}>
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
