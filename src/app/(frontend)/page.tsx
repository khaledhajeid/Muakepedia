import { SearchForm } from '@/components/site/SearchForm'
import { domains } from '@/content/domains'
import { ar } from '@/i18n/ar'

export default function HomePage() {
  return (
    <div className="mx-auto max-w-page px-5 sm:px-8">
      <section className="pt-16 pb-14 text-center sm:pt-24 sm:pb-20" aria-labelledby="site-title">
        <h1
          id="site-title"
          className="text-[clamp(2.5rem,7vw,4.75rem)] leading-[1.35] font-bold text-rubric"
        >
          {ar.site.name}
        </h1>
        <p lang="en" dir="ltr" className="mt-1 text-base tracking-[0.08em] text-ink-muted">
          {ar.site.latinName}
        </p>
        <p className="mx-auto mt-6 max-w-measure text-xl leading-loose text-balance">
          {ar.site.description}
        </p>
        <ul className="mx-auto mt-6 flex max-w-measure flex-wrap justify-center gap-x-6 gap-y-1 border-y border-rule py-2 font-label text-sm text-ink-muted">
          {ar.site.provenance.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
        <div className="mt-12">
          <SearchForm />
        </div>
      </section>

      <section aria-labelledby="domains-heading" className="pt-4">
        <div className="mx-auto max-w-4xl">
          {/* Apparatus rule: the short full-ink rule that opens a critical edition's notes */}
          <hr className="mb-8 w-24 border-0 border-t border-rule-strong" />
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h2 id="domains-heading" className="text-3xl font-bold text-rubric">
              {ar.home.domainsHeading}
            </h2>
            <p className="font-label text-sm text-ink-muted">{ar.home.domainsNote}</p>
          </div>
          <ul className="mt-6 grid gap-x-12 sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-4">
            {domains.map((domain) => (
              <li
                key={domain.code}
                className="flex items-baseline justify-between gap-4 border-b border-rule py-4"
              >
                <span className="text-xl">{domain.name}</span>
                <span
                  lang="en"
                  dir="ltr"
                  className="shrink-0 text-xs tracking-[0.08em] text-ink-muted tabular-nums"
                >
                  {domain.code}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  )
}
