'use client'

import {
  type ReactNode,
  useDeferredValue,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'

import { ar } from '@/i18n/site'
import { ancestry, matchNodes, type PublicNode } from '@/tree/public'

import { NodeRow } from './NodeRow'

const t = ar.treePage

const noop = () => () => {}
/** True once hydrated: the filter and the expand buttons need script, so they wait for it. */
const useHydrated = () =>
  useSyncExternalStore(
    noop,
    () => true,
    () => false,
  )

const textButton =
  'min-h-11 cursor-pointer px-1 font-label text-sm text-rubric transition-colors duration-150 hover:text-rubric-hover'

/**
 * The tree with its controls: a filter that lists the matching nodes (with where they sit)
 * in place of the tree, and buttons opening or closing every branch. The tree itself is
 * rendered by the server and works without script.
 */
export function TreeExplorer({ nodes, children }: { nodes: PublicNode[]; children: ReactNode }) {
  const hydrated = useHydrated()
  const [query, setQuery] = useState('')
  const deferred = useDeferredValue(query)
  const tree = useRef<HTMLDivElement>(null)
  const id = useId()

  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes])
  const q = deferred.trim()
  const matches = useMemo(() => (q ? matchNodes(nodes, q) : []), [nodes, q])

  const setAll = (open: boolean) =>
    tree.current?.querySelectorAll('details').forEach((d) => {
      d.open = open
    })

  return (
    <>
      {/* Laid out before hydration so the tree doesn't move; usable only with script. */}
      <div
        aria-hidden={!hydrated || undefined}
        className={`flex flex-wrap items-end justify-between gap-x-8 gap-y-4 pb-6 ${hydrated ? '' : 'invisible'}`}
      >
        <div className="w-full max-w-sm">
          <label htmlFor={`${id}-filter`} className="font-label text-sm text-ink-muted">
            {t.filterLabel}
          </label>
          <input
            id={`${id}-filter`}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.filterPlaceholder}
            autoComplete="off"
            aria-controls={`${id}-results`}
            className="mt-1 w-full border-b border-rule-strong bg-transparent py-2 text-lg text-ink placeholder:text-ink-muted focus:border-rubric focus:shadow-[0_2px_0_0_var(--rubric)] focus:outline-none"
          />
        </div>
        {!q && (
          <div className="flex gap-x-4">
            <button type="button" className={textButton} onClick={() => setAll(true)}>
              {t.expandAll}
            </button>
            <button type="button" className={textButton} onClick={() => setAll(false)}>
              {t.collapseAll}
            </button>
          </div>
        )}
      </div>

      {/* Only the count is announced: the list itself would be read out at every letter. */}
      <p role="status" className="sr-only">
        {q && (matches.length ? t.matches(ar.counts.number(matches.length)) : t.noMatch(q))}
      </p>
      <div id={`${id}-results`}>
        {q &&
          (matches.length ? (
            <section aria-label={t.results}>
              <p className="border-b border-rule-strong pb-2 font-label text-sm text-ink-muted">
                {t.matches(ar.counts.number(matches.length))}
              </p>
              <ul role="list">
                {matches.map((node) => {
                  const above = ancestry(node, byId)
                    .map((a) => a.nameAr)
                    .join(' › ')
                  return (
                    <li key={node.id} className="flex border-b border-rule py-3">
                      <NodeRow node={node} context={above || undefined} />
                    </li>
                  )
                })}
              </ul>
            </section>
          ) : (
            <p className="border-t border-rule-strong pt-4 text-lg">{t.noMatch(q)}</p>
          ))}
      </div>

      <div ref={tree} hidden={Boolean(q)}>
        {children}
      </div>
    </>
  )
}
