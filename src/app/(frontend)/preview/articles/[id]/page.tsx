import config from '@payload-config'
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { Bibliography } from '@/components/body/Bibliography'
import { Infobox } from '@/components/body/Infobox'
import { ArticleBody, bodyContext, Footnotes } from '@/components/body/render'
import { RefreshOnSave } from '@/components/preview/RefreshOnSave'
import { ar } from '@/i18n/ar'
import { loadArticlePreview } from '@/lib/articlePreview'
import { previewPath } from '@/lib/previewPath'

import 'katex/dist/katex.min.css'
import '../../../article.css'

const t = ar.preview

// Per viewer and per save: never cached, never indexed.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: t.label,
  robots: { index: false, follow: false },
}

const savedFormat = new Intl.DateTimeFormat('ar-u-nu-arab', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Riyadh',
})

/**
 * The draft of an article as readers will see it once published (P2-15): shown in the
 * admin's live-preview pane, refreshed on every save, and openable in its own tab. Staff
 * only, with their own access; anyone else is sent to sign in.
 */
export default async function ArticlePreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: await headers() })
  const result = await loadArticlePreview(payload, id, user)
  if (!result.ok) {
    if (result.reason === 'notFound') notFound()
    redirect(`/admin/login?redirect=${encodeURIComponent(previewPath(id))}`)
  }

  const { article, state, authors, infobox, data } = result.preview
  const ctx = bodyContext(article.body, data)
  const hasBody = (article.body?.root?.children ?? []).some(
    (n) => n.type !== 'paragraph' || (n.children as unknown[] | undefined)?.length,
  )

  return (
    <article className="mk-article mx-auto max-w-page px-5 pb-16 sm:px-8">
      <RefreshOnSave />
      <p className="mk-preview-strip" role="status">
        <strong>{t.label}</strong>
        <span>{t.hidden}</span>
        <span>{t[state]}</span>
        <span lang="en" dir="ltr">
          {article.code}
        </span>
        <time dateTime={article.updatedAt}>
          {t.savedAt(savedFormat.format(new Date(article.updatedAt)))}
        </time>
      </p>

      <header className="mk-article__head">
        <h1>{article.titleAr || t.untitled}</h1>
        {article.titleEn && (
          <p className="mk-article__title-en" lang="en" dir="ltr">
            {article.titleEn}
          </p>
        )}
        {authors.length > 0 && <p className="mk-article__byline">{t.byline(authors.join('، '))}</p>}
      </header>

      <div
        className={
          infobox?.entries.length ? 'mk-article__grid mk-article__grid--aside' : 'mk-article__grid'
        }
      >
        {infobox && (
          <Infobox title={infobox.title} entries={infobox.entries} nodes={infobox.nodes} />
        )}
        <div className="mk-article__text">
          {article.summary && <p className="mk-article__summary">{article.summary}</p>}
          {hasBody ? (
            <ArticleBody state={article.body} ctx={ctx} />
          ) : (
            <p className="mk-article__empty">{t.empty}</p>
          )}
          <Footnotes state={article.body} ctx={ctx} />
          <Bibliography data={data} />
          <p className="mk-article__later">{t.later}</p>
        </div>
      </div>
    </article>
  )
}
