import { ar } from '@/i18n/ar'

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-rule">
      <div className="mx-auto flex max-w-page flex-wrap items-baseline justify-between gap-x-8 gap-y-2 px-5 py-8 font-label text-sm text-ink-muted sm:px-8">
        <p>{ar.site.publisher}</p>
        <p lang="en" dir="ltr">
          {ar.site.latinName}
        </p>
      </div>
    </footer>
  )
}
