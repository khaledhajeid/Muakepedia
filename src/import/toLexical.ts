import { FOOTNOTE_BLOCK, FOOTNOTE_MAX_CHARS } from '@/lexical/footnotes'
import { cleanPastedBody } from '@/lexical/pasteCleanup'
import {
  gridShape,
  TABLE_BLOCK,
  TABLE_MAX_COLUMNS,
  TABLE_MAX_ROWS,
  TABLE_TITLE_MAX_CHARS,
} from '@/lexical/tables'

import { EQUATION_MARK, IMAGE_MARK, imageMark } from './marks'

/*
 * A Word document's HTML (from mammoth, src/import/word.ts) as an article: its title, and its
 * text as the body editor stores it (P6-01). The HTML goes through the same clean-up as text
 * pasted from Word (src/lexical/pasteCleanup.ts), so an import and a paste agree on headings,
 * links and spacing; footnotes and tables, which a paste loses or leaves loose, become the
 * editor's own blocks.
 *
 * Works on a DOM: the browser's, or jsdom's in tests.
 */

type Node_ = Record<string, unknown> & { type: string }

/** Lexical's text format bits. */
const BOLD = 1
const ITALIC = 2
const SUBSCRIPT = 32
const SUPERSCRIPT = 64

/** A footnote's place in the text while the HTML is cleaned: private-use characters. */
const NOTE = /\uE000(\d+)\uE001/

export type ImportCounts = {
  words: number
  headings: number
  footnotes: number
  /** Notes longer than the editor takes. */
  longFootnotes: number
  tables: number
  /** Tables whose title wasn't found above them; one is required to publish. */
  untitledTables: number
  /** Tables past the editor's limits. */
  largeTables: number
  images: number
  equations: number
  /** The text ends in a typed list of sources, which the site builds from References. */
  sourceList: boolean
}

export type ImportedArticle = { title: string; body: { root: Node_ }; counts: ImportCounts }

const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')

const base = { direction: null, format: '' as const, indent: 0, version: 1 }
const paragraph = (children: Node_[]): Node_ => ({
  ...base,
  type: 'paragraph',
  children,
  textFormat: 0,
  textStyle: '',
})
const state = (children: Node_[]) => ({ root: { ...base, type: 'root', children } })
const textNode = (text: string, format: number): Node_ => ({
  type: 'text',
  text,
  format,
  detail: 0,
  mode: 'normal',
  style: '',
  version: 1,
})

const plain = (node: Node | null | undefined) =>
  (node?.textContent ?? '').replace(/\s+/g, ' ').trim()

const CAPTION = /^(?:ال)?جدول\s*(?:رقم\s*)?\(?[\d٠-٩]+\)?|^table\s*\d+/i
const SOURCES =
  /^(?:قائمة\s+)?(?:ال)?(?:مصادر|مراجع)(?:\s+و(?:ال)?(?:مصادر|مراجع))?\s*:?$|^(?:references|bibliography)\s*:?$/i

function formatOf(el: HTMLElement, format: number): number {
  const tag = el.tagName
  const weight = el.style.fontWeight
  let out = format
  if (weight === 'normal') out &= ~BOLD
  else if (tag === 'B' || tag === 'STRONG' || weight === 'bold' || Number(weight) >= 600) {
    out |= BOLD
  }
  if (tag === 'I' || tag === 'EM' || el.style.fontStyle === 'italic') out |= ITALIC
  const align = el.style.verticalAlign
  if (tag === 'SUB' || align === 'sub') out = (out & ~SUPERSCRIPT) | SUBSCRIPT
  if (tag === 'SUP' || align === 'super') out = (out & ~SUBSCRIPT) | SUPERSCRIPT
  return out
}

type Context = {
  /** The notes' content, by the number their place carries. */
  notes: Node_[][]
  /** Inside a table a note can't be one: the grid takes none, so its text goes in brackets. */
  inTable: boolean
}

function inline(parent: Node, ctx: Context, format = 0, inLink = false): Node_[] {
  const out: Node_[] = []
  for (const child of Array.from(parent.childNodes)) {
    if (child.nodeType === 3) {
      const parts = (child.textContent ?? '').replace(/\s+/g, ' ').split(NOTE)
      parts.forEach((part, i) => {
        if (i % 2 === 0) {
          if (part) out.push(textNode(part, format))
          return
        }
        const note = ctx.notes[Number(part)]
        if (!note?.length) return
        if (ctx.inTable || inLink) {
          out.push(textNode(' (', 0), ...note, textNode(')', 0))
        } else {
          out.push({
            type: 'inlineBlock',
            version: 1,
            fields: { id: newId(), blockType: FOOTNOTE_BLOCK, note: state([paragraph(note)]) },
          })
        }
      })
      continue
    }
    if (child.nodeType !== 1) continue
    const el = child as HTMLElement
    if (el.tagName === 'BR') {
      out.push({ type: 'linebreak', version: 1 })
    } else if (el.tagName === 'A' && !inLink && el.getAttribute('href')) {
      const children = inline(el, ctx, format, true)
      if (!children.length) continue
      out.push({
        ...base,
        type: 'link',
        version: 3,
        id: newId(),
        fields: { linkType: 'custom', newTab: false, url: el.getAttribute('href')!.trim() },
        children,
      })
    } else {
      // Blocks inside an inline place (a cell's or a quotation's paragraphs) keep apart.
      const block = /^(P|DIV|LI|TR|H[1-6])$/.test(el.tagName)
      const children = inline(el, ctx, formatOf(el, format), inLink)
      if (block && children.length && out.length) out.push({ type: 'linebreak', version: 1 })
      out.push(...children)
    }
  }
  return tidy(out)
}

/** Joins runs Word split and trims a line's outer spaces, so the text is as typed. */
function tidy(nodes: Node_[]): Node_[] {
  const out: Node_[] = []
  for (const node of nodes) {
    const last = out.at(-1)
    if (node.type === 'text' && last?.type === 'text' && last.format === node.format) {
      last.text = `${last.text as string}${node.text as string}`.replace(/ {2,}/g, ' ')
    } else out.push(node)
  }
  return out
}

function trimLine(nodes: Node_[]): Node_[] {
  const out = [...nodes]
  const empty = (n: Node_ | undefined) =>
    n != null && (n.type === 'linebreak' || (n.type === 'text' && !(n.text as string).trim()))
  while (empty(out[0])) out.shift()
  while (empty(out.at(-1))) out.pop()
  const [first, last] = [out[0], out.at(-1)]
  if (first?.type === 'text') first.text = (first.text as string).trimStart()
  if (last?.type === 'text') last.text = (last.text as string).trimEnd()
  return out
}

const line = (el: Node, ctx: Context) => trimLine(inline(el, ctx))

function list(el: Element, ctx: Context, indent = 0): Node_ {
  const ordered = el.tagName === 'OL'
  const children: Node_[] = []
  let value = 1
  for (const li of Array.from(el.children)) {
    const nested = Array.from(li.children).filter((c) => /^(UL|OL)$/.test(c.tagName))
    for (const n of nested) n.remove()
    const content = line(li, ctx)
    if (content.length) {
      children.push({ ...base, type: 'listitem', indent, value: value++, children: content })
    }
    // Lexical holds a nested list in an item of its own.
    for (const n of nested) {
      children.push({
        ...base,
        type: 'listitem',
        indent,
        value,
        children: [list(n, ctx, indent + 1)],
      })
    }
  }
  return {
    ...base,
    type: 'list',
    listType: ordered ? 'number' : 'bullet',
    tag: ordered ? 'ol' : 'ul',
    start: 1,
    children,
  }
}

const rowsOf = (table: Element) =>
  Array.from(table.querySelectorAll('tr')).filter((tr) => tr.closest('table') === table)
const cellsOf = (tr: Element) =>
  Array.from(tr.children).filter((c) => c.tagName === 'TD' || c.tagName === 'TH')

const span = (cell: Element, name: string) =>
  Math.max(1, Math.trunc(Number(cell.getAttribute(name))) || 1)

/** All of a row's text is bold: how most Word tables set their heading row apart. */
const boldRow = (cells: Node_[][]) => {
  const texts = cells.flat().filter((n) => n.type === 'text' && (n.text as string).trim())
  return texts.length > 0 && texts.every((n) => (n.format as number) & BOLD)
}

function table(el: Element, title: string | null, ctx: Context): Node_ {
  const inTable = { ...ctx, inTable: true }
  const rows = rowsOf(el).map((tr, i) => {
    const cells = cellsOf(tr)
    const contents = cells.map((cell) => line(cell, inTable))
    const header = tr.closest('thead') != null || (i === 0 && boldRow(contents))
    return {
      ...base,
      type: 'tablerow',
      children: cells.map((cell, c) => ({
        ...base,
        type: 'tablecell',
        backgroundColor: null,
        colSpan: span(cell, 'colspan'),
        rowSpan: span(cell, 'rowspan'),
        headerState: header || cell.tagName === 'TH' ? 1 : 0,
        children: [paragraph(contents[c]!)],
      })),
    }
  })
  return {
    ...base,
    type: 'block',
    version: 2,
    fields: {
      id: newId(),
      blockName: '',
      blockType: TABLE_BLOCK,
      title,
      grid: state([{ ...base, type: 'table', children: rows }]),
    },
  }
}

/** The title in a caption paragraph («الجدول 2: …»), without its number: ours is by position. */
function captionTitle(text: string): string | null {
  const match = CAPTION.exec(text)
  if (!match || text.length > TABLE_TITLE_MAX_CHARS) return null
  return text.slice(match[0].length).replace(/^[\s:.\-–—،()]+/, '') || null
}

function blocks(parent: Element, ctx: Context): Node_[] {
  const out: Node_[] = []
  let loose: Node[] = []
  const flush = () => {
    if (!loose.length) return
    const holder = parent.ownerDocument.createElement('p')
    holder.append(...loose.map((n) => n.cloneNode(true)))
    loose = []
    const children = line(holder, ctx)
    if (children.length) out.push(paragraph(children))
  }
  for (const child of Array.from(parent.childNodes)) {
    const tag = child.nodeType === 1 ? (child as Element).tagName : ''
    if (!/^(P|H[1-6]|UL|OL|BLOCKQUOTE|TABLE|DIV|SECTION|ARTICLE)$/.test(tag)) {
      if (child.nodeType === 1 || child.nodeType === 3) loose.push(child)
      continue
    }
    flush()
    const el = child as Element
    if (tag === 'P') {
      const children = line(el, ctx)
      if (children.length) out.push(paragraph(children))
    } else if (/^H/.test(tag)) {
      const children = line(el, ctx)
      if (children.length) {
        out.push({ ...base, type: 'heading', tag: tag.toLowerCase(), children })
      }
    } else if (tag === 'UL' || tag === 'OL') {
      const node = list(el, ctx)
      if ((node.children as Node_[]).length) out.push(node)
    } else if (tag === 'BLOCKQUOTE') {
      const children = line(el, ctx)
      if (children.length) out.push({ ...base, type: 'quote', children })
    } else if (tag === 'TABLE') {
      const rows = rowsOf(el)
      const cells = rows.flatMap(cellsOf)
      // A single cell is a frame drawn around text, not a table.
      if (cells.length === 1) {
        out.push(...blocks(cells[0]!, ctx))
        continue
      }
      if (!cells.length || !plain(el)) continue
      const before = el.previousElementSibling
      const title = before?.tagName === 'P' ? captionTitle(plain(before)) : null
      if (title) out.pop()
      out.push(table(el, title, ctx))
    } else out.push(...blocks(el, ctx))
  }
  flush()
  return out
}

/** Takes the notes out of mammoth's HTML, leaving each one's number where it is referred to. */
function takeNotes(body: HTMLElement): HTMLElement[] {
  const notes: HTMLElement[] = []
  const lists = new Set<Element>()
  for (const ref of Array.from(
    body.querySelectorAll('a[id^="footnote-ref-"], a[id^="endnote-ref-"]'),
  )) {
    const id = ref.id.replace('note-ref-', 'note-')
    const item = Array.from(body.querySelectorAll('li')).find((li) => li.id === id)
    const holder = body.ownerDocument.createElement('div')
    if (item) {
      holder.append(...Array.from(item.childNodes).map((n) => n.cloneNode(true)))
      holder.querySelectorAll(`a[href="#${ref.id}"]`).forEach((a) => a.remove())
      if (item.parentElement) lists.add(item.parentElement)
    }
    const place = ref.parentElement?.tagName === 'SUP' ? ref.parentElement : ref
    place.replaceWith(plain(holder) ? `\uE000${notes.length}\uE001` : '')
    notes.push(holder)
  }
  for (const l of lists) l.remove()
  return notes
}

const markImages = (root: HTMLElement) => {
  for (const img of Array.from(root.querySelectorAll('img'))) {
    img.replaceWith(imageMark(img.getAttribute('alt') ?? ''))
  }
}

/** The title: a paragraph in Word's Title style, or a lone main heading opening the text. */
function takeTitle(body: HTMLElement): string {
  const styled = body.querySelector('h1.mk-title')
  if (styled) {
    const title = plain(styled)
    styled.remove()
    if (title) return title
  }
  const mains = body.querySelectorAll('h1')
  const first = body.firstElementChild
  if (mains.length === 1 && first === mains[0]) {
    const title = plain(first)
    if (title) {
      first!.remove()
      return title
    }
  }
  return ''
}

const occurrences = (text: string, part: string) => text.split(part).length - 1

/** mammoth's HTML as an article. `fallbackTitle` is used when the document names none. */
export function articleFromHtml(
  html: string,
  fallbackTitle = '',
  parse: (html: string) => Document = (h) => new DOMParser().parseFromString(h, 'text/html'),
): ImportedArticle {
  const { body } = parse(html)
  markImages(body)
  const holders = takeNotes(body)
  const title = takeTitle(body).replace(new RegExp(NOTE, 'g'), '').trim() || fallbackTitle.trim()
  cleanPastedBody(body)

  const ctx: Context = { notes: [], inTable: false }
  ctx.notes = holders.map((holder) => {
    cleanPastedBody(holder)
    return line(holder, { notes: [], inTable: false })
  })

  const words = plain(body).replace(new RegExp(NOTE, 'g'), ' ')
  const headings = Array.from(body.querySelectorAll('h2,h3,h4'))
  const sourceList = Array.from(body.querySelectorAll('h2,h3,h4,p')).some((el) =>
    SOURCES.test(plain(el)),
  )
  const children = blocks(body, ctx)

  type TableFields = { blockType?: string; title?: string | null; grid?: unknown }
  const tables = children
    .filter((n) => n.type === 'block')
    .map((n) => n.fields as TableFields)
    .filter((f) => f.blockType === TABLE_BLOCK)
  const root = state(children.length ? children : [paragraph([])])
  const serialized = JSON.stringify(root)
  return {
    title,
    body: root,
    counts: {
      words: words ? words.split(' ').filter(Boolean).length : 0,
      headings: headings.length,
      footnotes: holders.filter((h) => plain(h)).length,
      longFootnotes: holders.filter((h) => plain(h).length > FOOTNOTE_MAX_CHARS).length,
      tables: tables.length,
      untitledTables: tables.filter((f) => !f.title).length,
      largeTables: tables.filter((f) => {
        const { rows, columns } = gridShape(f.grid)
        return rows > TABLE_MAX_ROWS || columns > TABLE_MAX_COLUMNS
      }).length,
      images: occurrences(serialized, IMAGE_MARK),
      equations: occurrences(serialized, EQUATION_MARK),
      sourceList,
    },
  }
}

/** A body from plain text (a sheet's cell): a paragraph for each line. */
export const bodyFromText = (text: string) =>
  state(
    text
      .split(/\r?\n/)
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .map((l) => paragraph([textNode(l, 0)])),
  )
