/**
 * Article body → React for the public site (P2-10). Every node the editor can store has a
 * rendering here (src/lexical/editor.ts): paragraphs, headings with anchors, lists, quotations,
 * links, author–date citations, footnotes, figures, galleries, tables, formulas, callouts,
 * videos, authority identifiers and terms of the term base. A node it doesn't know renders its children, or nothing:
 * never its raw data.
 *
 * Rendering is a plain synchronous walk, so it works in Server Components and in tests. What
 * the body points to (references, images, linked articles) is loaded beforehand by
 * `loadBodyData` (src/lib/body/load.ts) and passed in; anything missing from it (an image not
 * yet approved, an article not published) is left out or shown as plain text, never linked.
 *
 * Links are checked again here (`isSafeLinkUrl`) although the server checked them on save;
 * video players are rebuilt from parsed ids; formulas go through KaTeX with `trust: false`;
 * bibliography entries are citeproc's escaped HTML. Nothing else is inserted as HTML.
 */

import Image from 'next/image'
import { Fragment, type ReactNode } from 'react'

import { ar } from '@/i18n/ar'
import { AUTHORITY_BLOCK, authorityLink } from '@/lexical/authorities'
import { CALLOUT_BLOCK, isCalloutKind } from '@/lexical/callouts'
import {
  CITATION_BLOCK,
  type CitationFields,
  formatCitation,
  isArabicReference,
  referenceId,
  yearSuffixes,
} from '@/lexical/citations'
import { FIGURE_BLOCK, figureMediaId, type FigureFields } from '@/lexical/figures'
import { FOOTNOTE_BLOCK } from '@/lexical/footnotes'
import { GALLERY_BLOCK, mediaIds } from '@/lexical/galleries'
import { GLOSSARY_BLOCK, glossaryConceptId } from '@/lexical/glossary'
import { linkedArticleId } from '@/lexical/linkFeature'
import { isSafeLinkUrl } from '@/lexical/linkUrl'
import { CHEM_BLOCK, EQUATION_BLOCK, isNotation, MATH_BLOCK, renderFormula } from '@/lexical/math'
import { TABLE_BLOCK } from '@/lexical/tables'
import { parseVideoUrl, VIDEO_BLOCK } from '@/lexical/video'
import { type ContentsEntry, contentsOf } from '@/lib/body/contents'
import { anchors, type LexicalNode, type Outline, outline as outlineOf } from '@/lib/body/outline'
import type { CslItem } from '@/lib/csl'

import { EquationScroll } from './EquationScroll'

const t = ar.article

/* Data ----------------------------------------------------------------------------------- */

export type MediaView = {
  id: number | string
  url: string
  width: number
  height: number
  alt: string
  caption?: string | null
  credit: string
  license: keyof typeof ar.media.licenses
  sourceUrl?: string | null
}

export type ArticleLink = { href: string; title: string }

/** A concept of the term base a term links to: its page, and its definition for the tooltip. */
export type ConceptLink = { href: string; definition: string | null }

/** What the body points to, loaded by `loadBodyData`, keyed by id as a string. */
export type BodyData = {
  references: Map<string, CslItem>
  media: Map<string, MediaView>
  articles: Map<string, ArticleLink>
  /** Concepts readers can see (P2-26); a term whose concept is missing stays plain text. */
  concepts?: Map<string, ConceptLink>
}

export type BodyContext = {
  data: BodyData
  outline: Outline
  /** Year letters for same-author, same-year works (2021أ, 2021b). */
  suffixes: Map<string, string>
  /** Inside a link already: inline links and citations render as text. */
  inLink?: boolean
  /** A citation node's anchor, the target of its reference's back-link (P3-09). */
  citeAnchors: WeakMap<object, string>
  /** Each reference's citations in the text, in reading order: its back-links. */
  citedFrom: Map<string, string[]>
}

/** Prepares a body for rendering: its outline, year letters and the places it cites. */
export function bodyContext(state: unknown, data: BodyData): BodyContext {
  const refs = [...data.references].map(([id, csl]) => ({ id, csl }))
  const outline = outlineOf(state)
  return { data, outline, suffixes: yearSuffixes(refs), ...citationSites(state, data, outline) }
}

/** The rich texts a block shows on the page; a block that renders nothing shows none. */
function shownStates(node: LexicalNode, data: BodyData, outline: Outline): unknown[] {
  const fields = node.fields ?? {}
  switch (fields.blockType) {
    case FIGURE_BLOCK: {
      const id = figureMediaId(fields as FigureFields)
      const shown =
        id != null && data.media.has(String(id)) && outline.figures.has(String(fields.id ?? ''))
      return shown ? [fields.caption] : []
    }
    case GALLERY_BLOCK:
      return mediaIds(fields.images).some((id) => data.media.has(String(id)))
        ? [fields.caption]
        : []
    case TABLE_BLOCK:
      return outline.tables.has(String(fields.id ?? '')) ? [fields.grid, fields.source] : []
    case CALLOUT_BLOCK:
      return [fields.body]
    case VIDEO_BLOCK: {
      const title = typeof fields.title === 'string' ? fields.title.trim() : ''
      return parseVideoUrl(fields.url) && title ? [fields.caption] : []
    }
    default:
      return []
  }
}

/**
 * Where the page cites each reference, in reading order: the text (with the rich texts of
 * its blocks where they show), then the notes. A citation inside a link is plain text, so
 * it is no place to come back to; nor is one whose reference isn't listed.
 */
function citationSites(state: unknown, data: BodyData, outline: Outline) {
  const citeAnchors = new WeakMap<object, string>()
  const citedFrom = new Map<string, string[]>()
  const notes: unknown[] = []
  const walk = (list: LexicalNode[] | undefined, inLink: boolean): void =>
    list?.forEach((n) => {
      const fields = n.fields ?? {}
      if (n.type === 'link' || n.type === 'autolink') return walk(n.children, true)
      if (n.type === 'inlineBlock') {
        if (fields.blockType === FOOTNOTE_BLOCK) {
          if (outline.footnotes.has(String(fields.id ?? ''))) notes.push(fields.note)
          return
        }
        if (fields.blockType !== CITATION_BLOCK || inLink) return
        const id = referenceId(fields as CitationFields)
        if (id == null || !data.references.has(String(id))) return
        const sites = citedFrom.get(String(id)) ?? []
        const anchor = anchors.citation(id, sites.length + 1)
        sites.push(anchor)
        citedFrom.set(String(id), sites)
        citeAnchors.set(n, anchor)
        return
      }
      if (n.type === 'block') return shownStates(n, data, outline).forEach((s) => text(s))
      walk(n.children, inLink)
    })
  const text = (s: unknown) => walk((s as { root?: LexicalNode } | null)?.root?.children, false)
  text(state)
  for (let i = 0; i < notes.length; i++) text(notes[i])
  return { citeAnchors, citedFrom }
}

/* Text ----------------------------------------------------------------------------------- */

// Lexical's text format bits (lexical/LexicalConstants).
const BOLD = 1
const ITALIC = 2
const SUBSCRIPT = 32
const SUPERSCRIPT = 64

function textNode(node: LexicalNode): ReactNode {
  const format = typeof node.format === 'number' ? node.format : 0
  let out: ReactNode = node.text ?? ''
  if (format & SUBSCRIPT) out = <sub>{out}</sub>
  else if (format & SUPERSCRIPT) out = <sup>{out}</sup>
  if (format & ITALIC) out = <em>{out}</em>
  if (format & BOLD) out = <strong>{out}</strong>
  return out
}

/** `dir` for a block whose text runs the other way from the page (English inside Arabic). */
const dirOf = (node: LexicalNode) => (node.direction === 'ltr' ? 'ltr' : undefined)

/** Said as English beside `dir`, so a screen reader changes voice for a Latin-script passage. */
const langOf = (dir: 'ltr' | undefined) => (dir ? 'en' : undefined)

const isEmpty = (node: LexicalNode) =>
  !node.children?.some((c) => c.type !== 'text' || (c.text ?? '').trim() !== '')

/* Links ---------------------------------------------------------------------------------- */

const isWebUrl = (url: string) => /^https?:\/\//i.test(url)

function link(node: LexicalNode, ctx: BodyContext): ReactNode {
  const children = nodes(node.children, { ...ctx, inLink: true })
  if (ctx.inLink) return children
  const fields = node.fields ?? {}
  if (fields.linkType === 'internal') {
    const id = linkedArticleId(fields.doc)
    const target = id == null ? undefined : ctx.data.articles.get(String(id))
    // An article that isn't public (a draft, archived) is named, not linked.
    return target ? <a href={target.href}>{children}</a> : children
  }
  const url = typeof fields.url === 'string' ? fields.url.trim() : ''
  if (!isSafeLinkUrl(url)) return children
  const web = isWebUrl(url)
  return (
    <a
      href={url}
      rel={web ? 'noopener noreferrer' : undefined}
      target={web && fields.newTab ? '_blank' : undefined}
    >
      {children}
    </a>
  )
}

/* Inline blocks -------------------------------------------------------------------------- */

function citation(node: LexicalNode, ctx: BodyContext): ReactNode {
  const fields = (node.fields ?? {}) as CitationFields
  const id = referenceId(fields)
  const item = id == null ? undefined : ctx.data.references.get(String(id))
  if (!item) return null
  const text = formatCitation(fields, item, ctx.suffixes.get(String(id)))
  // A citation of a Latin-script source keeps its own direction inside Arabic text.
  const dir = isArabicReference(item) ? undefined : 'ltr'
  if (ctx.inLink)
    return (
      <bdi dir={dir} lang={langOf(dir)}>
        {text}
      </bdi>
    )
  return (
    <a
      className="mk-cite"
      href={`#${anchors.reference(id!)}`}
      id={ctx.citeAnchors.get(node)}
      dir={dir}
      lang={langOf(dir)}
    >
      {text}
    </a>
  )
}

function formula(source: unknown, notation: 'math' | 'chem', display: boolean): ReactNode {
  const result = renderFormula(source, { notation, display })
  const Tag = display ? 'div' : 'span'
  if (!result.ok) {
    // Checked on save, so only a KaTeX upgrade could get here: show the source as written.
    return (
      <Tag className="mk-formula mk-formula--source" dir="ltr">
        <code>{typeof source === 'string' ? source : ''}</code>
      </Tag>
    )
  }
  return (
    <Tag
      className={display ? 'mk-formula mk-formula--display' : 'mk-formula'}
      dir="ltr"
      // KaTeX output with trust: false (src/lexical/math.ts): escaped, no links or styles.
      dangerouslySetInnerHTML={{ __html: result.html }}
    />
  )
}

function footnoteRef(fields: Record<string, unknown>, ctx: BodyContext): ReactNode {
  const n = ctx.outline.footnotes.get(String(fields.id ?? ''))
  if (!n) return null
  return (
    <sup className="mk-fn-ref">
      <a href={`#${anchors.footnote(n)}`} id={anchors.footnoteRef(n)} aria-label={t.footnote(n)}>
        [{n}]
      </a>
    </sup>
  )
}

function authority(fields: Record<string, unknown>, ctx: BodyContext): ReactNode {
  const found = authorityLink(fields.authority, fields.identifier)
  if (!found) return null
  const label = `${found.name}: ${found.id}`
  if (ctx.inLink)
    return (
      <bdi dir="ltr" lang="en">
        {label}
      </bdi>
    )
  return (
    <a
      className="mk-authority"
      href={found.url}
      rel="noopener noreferrer external"
      dir="ltr"
      lang="en"
    >
      {label}
    </a>
  )
}

function glossaryTerm(fields: Record<string, unknown>, ctx: BodyContext): ReactNode {
  const text = typeof fields.text === 'string' ? fields.text : ''
  const id = glossaryConceptId(fields)
  const target = id == null ? undefined : ctx.data.concepts?.get(String(id))
  if (!text || !target || ctx.inLink) return text
  return (
    <a className="mk-term" href={target.href} title={target.definition ?? undefined}>
      {text}
    </a>
  )
}

function inlineBlock(node: LexicalNode, ctx: BodyContext): ReactNode {
  const fields = node.fields ?? {}
  switch (fields.blockType) {
    case CITATION_BLOCK:
      return citation(node, ctx)
    case FOOTNOTE_BLOCK:
      return footnoteRef(fields, ctx)
    case MATH_BLOCK:
      return formula(fields.tex, 'math', false)
    case CHEM_BLOCK:
      return formula(fields.formula, 'chem', false)
    case AUTHORITY_BLOCK:
      return authority(fields, ctx)
    case GLOSSARY_BLOCK:
      return glossaryTerm(fields, ctx)
    default:
      return null
  }
}

/* Blocks --------------------------------------------------------------------------------- */

/** A short rich text held in a block (caption, source line, callout body, note). */
export function richText(state: unknown, ctx: BodyContext): ReactNode {
  const root = (state as { root?: LexicalNode } | null)?.root
  return root ? nodes(root.children, ctx) : null
}

/** A rich text that is one short paragraph or more, rendered inline (in a caption line). */
function inlineText(state: unknown, ctx: BodyContext): ReactNode {
  const paragraphs = ((state as { root?: LexicalNode } | null)?.root?.children ?? []).filter(
    (p) => !isEmpty(p),
  )
  if (!paragraphs.length) return null
  return paragraphs.map((p, i) => (
    <Fragment key={i}>
      {i > 0 && ' '}
      {nodes(p.children, ctx)}
    </Fragment>
  ))
}

/** Whether a rich text holds anything but empty paragraphs. */
export const hasText = (state: unknown) =>
  ((state as { root?: LexicalNode } | null)?.root?.children ?? []).some((p) => !isEmpty(p))

/** Content followed by a space, or nothing when there is no content. */
const spaced = (content: ReactNode) => (content ? <>{content} </> : null)

/** "المصدر: ناسا. ترخيص …", linked to the image's page when it has one. */
export function credit(media: MediaView): ReactNode {
  const source = media.sourceUrl && isWebUrl(media.sourceUrl) ? media.sourceUrl : null
  return (
    <span className="mk-credit">
      {t.source}{' '}
      {source ? (
        <a href={source} rel="noopener noreferrer">
          {media.credit}
        </a>
      ) : (
        media.credit
      )}
      {' · '}
      {ar.media.licenses[media.license] ?? media.license}
    </span>
  )
}

function image(media: MediaView, sizes: string): ReactNode {
  return (
    <Image
      src={media.url}
      alt={media.alt}
      width={media.width}
      height={media.height}
      sizes={sizes}
      loading="lazy"
    />
  )
}

const SIZES = {
  column: '(max-width: 48rem) 100vw, 42rem',
  wide: '(max-width: 72rem) 100vw, 68rem',
  gallery: '(max-width: 48rem) 50vw, 22rem',
}

function figure(node: LexicalNode, ctx: BodyContext): ReactNode {
  const fields = (node.fields ?? {}) as FigureFields
  const id = figureMediaId(fields)
  const media = id == null ? undefined : ctx.data.media.get(String(id))
  const n = ctx.outline.figures.get(String(fields.id ?? ''))
  if (!media || !n) return null
  const size = fields.size === 'wide' ? 'wide' : 'column'
  return (
    <figure id={anchors.figure(n)} className={`mk-figure mk-figure--${size}`}>
      {image(media, SIZES[size])}
      <figcaption>
        <span className="mk-figure__label">{t.figure(n)}</span>{' '}
        {spaced(hasText(fields.caption) ? inlineText(fields.caption, ctx) : media.caption)}
        {credit(media)}
      </figcaption>
    </figure>
  )
}

function gallery(node: LexicalNode, ctx: BodyContext): ReactNode {
  const fields = node.fields ?? {}
  const images = mediaIds(fields.images)
    .map((id) => ctx.data.media.get(String(id)))
    .filter((m): m is MediaView => Boolean(m))
  if (!images.length) return null
  return (
    <figure className="mk-gallery">
      <ul role="list" className="mk-gallery__images">
        {images.map((media, i) => (
          <li key={`${media.id}-${i}`}>
            <figure>
              {image(media, SIZES.gallery)}
              <figcaption>
                {spaced(media.caption)}
                {credit(media)}
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
      {hasText(fields.caption) && <figcaption>{inlineText(fields.caption, ctx)}</figcaption>}
    </figure>
  )
}

// @lexical/table TableCellHeaderStates: a cell in a header row (1), header column (2), both (3).
const HEADER_ROW = 1
const HEADER_COLUMN = 2

function cell(node: LexicalNode, ctx: BodyContext, key: number): ReactNode {
  const header = typeof node.headerState === 'number' ? node.headerState : 0
  const span = (v: unknown) => (typeof v === 'number' && v > 1 ? v : undefined)
  const props = { colSpan: span(node.colSpan), rowSpan: span(node.rowSpan) }
  const content = nodes(node.children, ctx)
  if (header & HEADER_ROW) {
    return (
      <th key={key} scope="col" {...props}>
        {content}
      </th>
    )
  }
  if (header & HEADER_COLUMN) {
    return (
      <th key={key} scope="row" {...props}>
        {content}
      </th>
    )
  }
  return (
    <td key={key} {...props}>
      {content}
    </td>
  )
}

function grid(state: unknown, ctx: BodyContext, labelledBy: string): ReactNode {
  const table = ((state as { root?: LexicalNode } | null)?.root?.children ?? []).find(
    (n) => n.type === 'table',
  )
  const rows = (table?.children ?? []).filter((r) => r.type === 'tablerow')
  if (!rows.length) return null
  const isHeadRow = (row: LexicalNode) =>
    (row.children ?? []).every(
      (c) => typeof c.headerState === 'number' && (c.headerState & HEADER_ROW) !== 0,
    )
  const headCount = rows.findIndex((r) => !isHeadRow(r))
  const head = headCount === -1 ? [] : rows.slice(0, headCount)
  const body = headCount === -1 ? rows : rows.slice(headCount)
  const row = (r: LexicalNode, i: number) => (
    <tr key={i}>{(r.children ?? []).map((c, j) => cell(c, ctx, j))}</tr>
  )
  return (
    <table aria-labelledby={labelledBy}>
      {head.length > 0 && <thead>{head.map(row)}</thead>}
      <tbody>{body.map(row)}</tbody>
    </table>
  )
}

function table(node: LexicalNode, ctx: BodyContext): ReactNode {
  const fields = node.fields ?? {}
  const n = ctx.outline.tables.get(String(fields.id ?? ''))
  if (!n) return null
  const title = typeof fields.title === 'string' ? fields.title.trim() : ''
  const id = anchors.table(n)
  return (
    <figure id={id} className="mk-table" aria-labelledby={`${id}-title`}>
      <figcaption id={`${id}-title`}>
        <span className="mk-table__label">{t.table(n)}</span> {title}
      </figcaption>
      {/* Wide tables scroll on their own; focusable so the keyboard can scroll them too. */}
      <div className="mk-table__scroll" role="region" aria-labelledby={`${id}-title`} tabIndex={0}>
        {grid(fields.grid, ctx, `${id}-title`)}
      </div>
      {hasText(fields.source) && (
        <p className="mk-table__source">
          {t.source} {inlineText(fields.source, ctx)}
        </p>
      )}
    </figure>
  )
}

function callout(node: LexicalNode, ctx: BodyContext): ReactNode {
  const fields = node.fields ?? {}
  const kind = isCalloutKind(fields.kind) ? fields.kind : 'note'
  const title = typeof fields.title === 'string' ? fields.title.trim() : ''
  return (
    <aside className={`mk-callout mk-callout--${kind}`} role="note">
      <p className="mk-callout__label">
        <strong>{ar.editor.callout.kinds[kind]}</strong>
        {title && `: ${title}`}
      </p>
      {richText(fields.body, ctx)}
    </aside>
  )
}

function video(node: LexicalNode, ctx: BodyContext): ReactNode {
  const fields = node.fields ?? {}
  const parsed = parseVideoUrl(fields.url)
  const title = typeof fields.title === 'string' ? fields.title.trim() : ''
  if (!parsed || !title) return null
  const by = typeof fields.credit === 'string' ? fields.credit.trim() : ''
  return (
    <figure className="mk-video">
      <div className="mk-video__frame">
        {/* The player address is rebuilt from the parsed ids (src/lexical/video.ts). */}
        <iframe
          src={parsed.embedUrl}
          title={title}
          loading="lazy"
          allow="encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
      <figcaption>
        {hasText(fields.caption) ? inlineText(fields.caption, ctx) : title}
        {by && ' '}
        {by && (
          <span className="mk-credit">
            {t.source} {by}
          </span>
        )}
      </figcaption>
    </figure>
  )
}

function block(node: LexicalNode, ctx: BodyContext): ReactNode {
  const fields = node.fields ?? {}
  switch (fields.blockType) {
    case FIGURE_BLOCK:
      return figure(node, ctx)
    case GALLERY_BLOCK:
      return gallery(node, ctx)
    case TABLE_BLOCK:
      return table(node, ctx)
    case EQUATION_BLOCK:
      return formula(fields.tex, isNotation(fields.notation) ? fields.notation : 'math', true)
    case CALLOUT_BLOCK:
      return callout(node, ctx)
    case VIDEO_BLOCK:
      return video(node, ctx)
    default:
      return null
  }
}

/* Nodes ---------------------------------------------------------------------------------- */

function node(n: LexicalNode, ctx: BodyContext): ReactNode {
  switch (n.type) {
    case 'text':
      return textNode(n)
    case 'linebreak':
      return <br />
    case 'tab':
      return ' '
    case 'paragraph':
      return isEmpty(n) ? null : (
        <p dir={dirOf(n)} lang={langOf(dirOf(n))}>
          {nodes(n.children, ctx)}
        </p>
      )
    case 'heading': {
      const Tag = n.tag === 'h3' ? 'h3' : n.tag === 'h4' ? 'h4' : 'h2'
      return (
        <Tag id={ctx.outline.headingId.get(n)} dir={dirOf(n)} lang={langOf(dirOf(n))}>
          {nodes(n.children, ctx)}
        </Tag>
      )
    }
    case 'list': {
      const ordered = n.listType === 'number'
      const Tag = ordered ? 'ol' : 'ul'
      const start = ordered && typeof n.start === 'number' && n.start !== 1 ? n.start : undefined
      return (
        <Tag start={start} dir={dirOf(n)} lang={langOf(dirOf(n))}>
          {nodes(n.children, ctx)}
        </Tag>
      )
    }
    case 'listitem': {
      // A nested list is stored as an item holding only that list.
      const nested = n.children?.length === 1 && n.children[0]?.type === 'list'
      return <li className={nested ? 'mk-li--nested' : undefined}>{nodes(n.children, ctx)}</li>
    }
    case 'quote':
      return (
        <blockquote dir={dirOf(n)} lang={langOf(dirOf(n))}>
          {nodes(n.children, ctx)}
        </blockquote>
      )
    case 'link':
    case 'autolink':
      return link(n, ctx)
    case 'inlineBlock':
      return inlineBlock(n, ctx)
    case 'block':
      return block(n, ctx)
    default:
      return n.children ? nodes(n.children, ctx) : null
  }
}

function nodes(list: LexicalNode[] | undefined, ctx: BodyContext): ReactNode {
  if (!list?.length) return null
  return list.map((n, i) => <Fragment key={i}>{node(n, ctx)}</Fragment>)
}

/* Components ----------------------------------------------------------------------------- */

const hasEquation = (state: unknown) =>
  ((state as { root?: LexicalNode } | null)?.root?.children ?? []).some(
    (n) => n.type === 'block' && n.fields?.blockType === EQUATION_BLOCK,
  )

/** The article's body. */
export function ArticleBody({ state, ctx }: { state: unknown; ctx: BodyContext }) {
  return (
    <div className="mk-body">
      {richText(state, ctx)}
      {hasEquation(state) && <EquationScroll label={t.equation} />}
    </div>
  )
}

/** The back-link's mark: an arrow turning back up the page. */
export function BackIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="mk-backlinks__icon"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 19V5M6.5 10.5 12 5l5.5 5.5" />
    </svg>
  )
}

/** The body's notes in calling order, each with its number. */
function noteList(state: unknown, ctx: BodyContext): { n: number; note: unknown }[] {
  const notes: { n: number; note: unknown }[] = []
  const walk = (list: LexicalNode[] | undefined) =>
    list?.forEach((n) => {
      if (n.type === 'inlineBlock' && n.fields?.blockType === FOOTNOTE_BLOCK) {
        const number = ctx.outline.footnotes.get(String(n.fields.id ?? ''))
        if (number) notes.push({ n: number, note: n.fields.note })
        return
      }
      walk(n.children)
    })
  walk((state as { root?: LexicalNode } | null)?.root?.children)
  return notes
}

/** The article's contents (P3-08): its headings, then the notes and references it has. */
export function articleContents(
  state: unknown,
  ctx: BodyContext,
  /** The sections after the references (P3-10), when the page shows them. */
  after: { id: string; text: string; present: boolean }[] = [],
): ContentsEntry[] {
  return contentsOf(ctx.outline.headings, [
    { id: 'footnotes', text: t.footnotes, present: noteList(state, ctx).length > 0 },
    { id: 'references', text: t.references, present: ctx.data.references.size > 0 },
    ...after,
  ])
}

/** The notes section (الهوامش), each note linked back to where it is called. */
export function Footnotes({ state, ctx }: { state: unknown; ctx: BodyContext }) {
  const notes = noteList(state, ctx)
  if (!notes.length) return null
  return (
    <section className="mk-footnotes" aria-labelledby="footnotes">
      <h2 id="footnotes">{t.footnotes}</h2>
      <ol role="list">
        {notes.map(({ n, note }) => (
          <li key={n} id={anchors.footnote(n)} value={n}>
            {inlineText(note, ctx)}{' '}
            <span className="mk-backlinks">
              <a href={`#${anchors.footnoteRef(n)}`} aria-label={t.backToText(n)}>
                <BackIcon />
              </a>
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}
