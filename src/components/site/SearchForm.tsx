import { ar } from '@/i18n/ar'

export const SEARCH_PATH = '/بحث' // rewritten to /search (src/lib/arabicRoutes.ts)

/** Site search entry, set as a ruled line. Plain GET form: works without JS. */
export function SearchForm({ defaultValue }: { defaultValue?: string }) {
  return (
    <form role="search" action={SEARCH_PATH} method="get" className="mx-auto w-full max-w-measure">
      <label htmlFor="site-search" className="sr-only">
        {ar.search.label}
      </label>
      <div className="flex items-end gap-4 border-b border-rule-strong pb-1 transition-shadow duration-150 focus-within:border-rubric focus-within:shadow-[0_2px_0_0_var(--rubric)] has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-4 has-[input:focus-visible]:outline-rubric">
        <input
          id="site-search"
          name="q"
          type="search"
          defaultValue={defaultValue}
          placeholder={ar.search.placeholder}
          autoComplete="off"
          enterKeyHint="search"
          className="min-w-0 flex-1 bg-transparent py-2 text-xl text-ink placeholder:text-ink-muted focus:outline-none focus-visible:outline-none"
        />
        <button
          type="submit"
          className="flex min-h-11 cursor-pointer items-center gap-2 px-1 font-label text-base text-rubric transition-colors duration-150 hover:text-rubric-hover"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          >
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m20 20-4.8-4.8" />
          </svg>
          {ar.search.submit}
        </button>
      </div>
    </form>
  )
}
