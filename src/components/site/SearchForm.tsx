import { ar } from '@/i18n/site'

import { SearchField } from './SearchField'

export const SEARCH_PATH = '/بحث' // rewritten to /search (src/lib/arabicRoutes.ts)

export function SearchIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m20 20-4.8-4.8" />
    </svg>
  )
}

/**
 * Site search entry: a white pill with its button inside (P6-08). Plain GET form: works without JS; with it, the field
 * suggests entries as the reader types (`SearchField`, P3-13). `compact` is the masthead's:
 * smaller, an icon-only submit, a fixed width.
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
      className={`relative ${compact ? 'w-64' : 'mx-auto w-full max-w-measure text-start'}`}
    >
      <label htmlFor={id} className="sr-only">
        {ar.search.label}
      </label>
      <div
        className={`flex items-center rounded-full border-2 bg-paper has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-rubric ${compact ? 'border-rule ps-4 focus-within:border-rubric' : 'gap-2 border-rubric p-1.5 ps-5 sm:ps-6'}`}
      >
        <SearchField
          id={id}
          defaultValue={defaultValue}
          placeholder={compact ? ar.search.placeholderShort : ar.search.placeholder}
          compact={compact}
        />
        <button
          type="submit"
          aria-label={compact ? ar.search.submit : undefined}
          className={`flex cursor-pointer items-center justify-center rounded-full transition-colors duration-150 ${compact ? 'size-10 text-rubric hover:bg-rubric/8' : 'min-h-11 bg-control px-5 text-base font-semibold text-control-ink hover:bg-control-hover sm:px-7'}`}
        >
          {compact ? <SearchIcon /> : ar.search.submit}
        </button>
      </div>
    </form>
  )
}
