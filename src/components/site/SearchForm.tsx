import { ar } from '@/i18n/ar'

export const SEARCH_PATH = '/بحث' // rewritten to /search (src/lib/arabicRoutes.ts)

export function SearchIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    >
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m20 20-4.8-4.8" />
    </svg>
  )
}

/**
 * Site search entry, set as a ruled line. Plain GET form: works without JS. `compact` is
 * the masthead's: body size, an icon-only submit, a fixed width.
 */
export function SearchForm({
  defaultValue,
  compact = false,
  id = 'site-search',
}: {
  defaultValue?: string
  compact?: boolean
  id?: string
}) {
  return (
    <form
      role="search"
      action={SEARCH_PATH}
      method="get"
      className={compact ? 'w-60' : 'mx-auto w-full max-w-measure'}
    >
      <label htmlFor={id} className="sr-only">
        {ar.search.label}
      </label>
      <div
        className={`flex items-end border-b border-rule-strong transition-shadow duration-150 focus-within:border-rubric focus-within:shadow-[0_2px_0_0_var(--rubric)] has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-4 has-[input:focus-visible]:outline-rubric ${compact ? 'gap-1' : 'gap-4 pb-1'}`}
      >
        <input
          id={id}
          name="q"
          type="search"
          defaultValue={defaultValue}
          placeholder={compact ? ar.search.placeholderShort : ar.search.placeholder}
          autoComplete="off"
          enterKeyHint="search"
          maxLength={200}
          className={`min-w-0 flex-1 bg-transparent text-ink placeholder:text-ink-muted focus:outline-none focus-visible:outline-none ${compact ? 'py-1 text-base' : 'py-2 text-xl'}`}
        />
        <button
          type="submit"
          aria-label={compact ? ar.search.submit : undefined}
          className={`flex cursor-pointer items-center gap-2 font-label text-base text-rubric transition-colors duration-150 hover:text-rubric-hover ${compact ? 'size-11 justify-center' : 'min-h-11 px-1'}`}
        >
          <SearchIcon />
          {!compact && ar.search.submit}
        </button>
      </div>
    </form>
  )
}
