import Link from 'next/link'

export type Crumb = { href: string; name: string }

const chevron = (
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

/**
 * A trail through the classification tree, in the label face, centered over an entry's
 * title (node page, article page). Every crumb is a page that exists.
 */
export function Breadcrumbs({ label, crumbs }: { label: string; crumbs: Crumb[] }) {
  return (
    <nav aria-label={label}>
      <ol className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 font-label text-sm text-ink-muted">
        {crumbs.map((crumb, i) => (
          <li key={crumb.href} className="flex items-center gap-x-2">
            {i > 0 && chevron}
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
  )
}
