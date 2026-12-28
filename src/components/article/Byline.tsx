import Link from 'next/link'
import { Fragment } from 'react'

import { ar } from '@/i18n/site'
import type { BylineAuthor } from '@/lib/articleView'
import { orcidUrl } from '@/lib/orcid'

import { AuthorName } from './AuthorName'

const t = ar.articlePage

const hasCard = (a: BylineAuthor) =>
  Boolean(a.nameEn || a.title || a.affiliation || a.bio || a.orcid)

/** The card's content: the public profile only (Authors' email stays with staff). */
function Card({ author }: { author: BylineAuthor }) {
  const role = [author.title, author.affiliation].filter(Boolean).join('، ')
  return (
    <>
      <span className="mk-byline__card-name">{author.nameAr}</span>
      {author.nameEn && (
        // The block keeps the card's alignment; the Latin run keeps its own direction.
        <span className="mk-byline__card-en">
          <span lang="en" dir="ltr">
            {author.nameEn}
          </span>
        </span>
      )}
      {role && <span className="mk-byline__card-role">{role}</span>}
      {author.bio && <span className="mk-byline__card-bio">{author.bio}</span>}
      {author.orcid && (
        <span className="mk-byline__card-id">
          <span lang="en" dir="ltr">
            {t.orcid}{' '}
            <a href={orcidUrl(author.orcid)} rel="noopener noreferrer">
              {author.orcid}
            </a>
          </span>
        </span>
      )}
      {author.href && (
        <span className="mk-byline__card-link">
          <Link href={author.href}>{ar.authorPage.pageLink}</Link>
        </span>
      )}
    </>
  )
}

/**
 * «بقلم …» with each author's card on their name (P3-05). The card ends with a link to the
 * author's page (P3-15) once they have one; a name with no card links to the page itself, or
 * stays plain text before there is one.
 */
export function Byline({ authors }: { authors: BylineAuthor[] }) {
  if (authors.length === 0) return null
  return (
    <div className="mk-article__byline mk-byline">
      {t.byline}{' '}
      {authors.map((a, i) => (
        <Fragment key={a.id}>
          {i > 0 && t.and}
          {hasCard(a) ? (
            <AuthorName name={a.nameAr} label={t.aboutAuthor(a.nameAr)}>
              <Card author={a} />
            </AuthorName>
          ) : a.href ? (
            <Link href={a.href} className="mk-byline__link">
              {a.nameAr}
            </Link>
          ) : (
            <span>{a.nameAr}</span>
          )}
        </Fragment>
      ))}
    </div>
  )
}
