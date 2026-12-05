/**
 * Cleans HTML pasted from Word, Google Docs and web pages before the editor imports it.
 *
 * The editor already turns bold, italic and sub/superscript markup into formats and drops
 * colours and fonts. What it would otherwise keep, or get wrong:
 * - Word lists arrive as paragraphs with a typed "·" or "1." in front; they become real lists.
 * - Alignment, indentation and `dir` are stored on each block; the site's typography decides
 *   these, and paragraph direction follows its text.
 * - Heading levels: the article title is the page's only h1, so the highest pasted heading
 *   becomes h2 and the rest follow, down to h4.
 * - Links other than http(s)/mailto (Word's footnote anchors `#_ftn1`, `file:` paths,
 *   `javascript:`) are unwrapped to their text.
 * - Images (Word's are local file paths) and embedded objects are dropped; figures are
 *   inserted from the media library.
 * - Empty paragraphs (Word's `<o:p>&nbsp;</o:p>` spacers) are removed and non-breaking spaces
 *   become ordinary ones.
 */

import { isSafeLinkUrl } from './linkUrl'

/** Elements removed along with their content. */
const DROP = new Set([
  'SCRIPT',
  'STYLE',
  'META',
  'LINK',
  'TITLE',
  'XML',
  'TEMPLATE',
  'IMG',
  'PICTURE',
  'SVG',
  'CANVAS',
  'OBJECT',
  'EMBED',
  'IFRAME',
  'VIDEO',
  'AUDIO',
  'INPUT',
  'BUTTON',
  'SELECT',
  'TEXTAREA',
  'FORM',
])

/** Attributes kept, per element; everything else (class, id, style, dir, lang, align…) goes. */
const KEEP_ATTRS: Record<string, string[]> = {
  A: ['href'],
  // Merged cells in a pasted table.
  TD: ['colspan', 'rowspan'],
  TH: ['colspan', 'rowspan'],
}

const HEADING = /^H([1-6])$/
const MAX_HEADING = 4

/** Inline styles the editor reads as text formats; nothing else survives. */
function keptStyle(el: HTMLElement): string {
  const s = el.style
  const kept: string[] = []
  const weight = s.fontWeight
  // `normal` matters on <b>: Google Docs wraps every paste in <b style="font-weight:normal">.
  if (weight === 'bold' || weight === 'normal' || Number(weight) >= 600) {
    kept.push(`font-weight:${Number(weight) >= 600 ? '700' : weight}`)
  }
  if (s.fontStyle === 'italic') kept.push('font-style:italic')
  if (s.verticalAlign === 'sub' || s.verticalAlign === 'super') {
    kept.push(`vertical-align:${s.verticalAlign}`)
  }
  return kept.join(';')
}

function rawStyle(el: Element): string {
  return (el.getAttribute('style') ?? '').replace(/\s+/g, '').toLowerCase()
}

/** Word list paragraphs carry `mso-list:l0 level2 lfo1` in their style attribute. */
function wordListInfo(el: Element): { list: string; level: number } | null {
  if (el.tagName !== 'P') return null
  const m = /mso-list:(l\d+)level(\d+)/.exec(rawStyle(el))
  return m ? { list: m[1], level: Number(m[2]) } : null
}

/** The typed marker Word puts in front of each item: "·", "o", "§" or "1.", "أ-", "a)". */
function takeWordMarker(p: Element): string {
  const marker = Array.from(p.querySelectorAll('span')).find((s) =>
    rawStyle(s).includes('mso-list:ignore'),
  )
  if (!marker) return ''
  const text = (marker.textContent ?? '').replace(/[\s ]+/g, '')
  marker.remove()
  return text
}

const ORDERED_MARKER = /^[\p{L}\p{N}]{1,6}[.)\-]$/u

/** Turns runs of Word list paragraphs into nested <ul>/<ol>. */
function convertWordLists(root: Element) {
  const doc = root.ownerDocument
  const paragraphs = Array.from(root.querySelectorAll('p')).filter((p) => wordListInfo(p))
  let stack: { list: HTMLElement; level: number }[] = []
  let lastItem: Element | null = null
  let lastListId = ''

  for (const p of paragraphs) {
    const info = wordListInfo(p)!
    // A new run starts unless this paragraph directly follows the previous item.
    const prev = previousElement(p)
    const continues = prev !== null && prev === lastItem && info.list === lastListId
    if (!continues) stack = []

    const ordered = ORDERED_MARKER.test(takeWordMarker(p))
    while (stack.length && stack[stack.length - 1].level > info.level) stack.pop()

    if (!stack.length || stack[stack.length - 1].level < info.level) {
      const list = doc.createElement(ordered ? 'ol' : 'ul')
      const parent = stack[stack.length - 1]
      if (parent) {
        const li = parent.list.lastElementChild ?? parent.list.appendChild(doc.createElement('li'))
        li.appendChild(list)
      } else {
        p.before(list)
      }
      stack.push({ list, level: info.level })
    }

    const li = doc.createElement('li')
    li.append(...Array.from(p.childNodes))
    stack[stack.length - 1].list.appendChild(li)
    // Keep the paragraph in place (empty) until the next one is checked, so "directly
    // follows" can be tested; it is removed as an empty block afterwards.
    lastItem = p
    lastListId = info.list
  }
  for (const p of paragraphs) p.remove()
}

/** Previous sibling element, skipping whitespace-only text and comments. */
function previousElement(el: Element): Element | null {
  let node = el.previousSibling
  while (node) {
    if (node.nodeType === 1) return node as Element
    if (node.nodeType === 3 && (node.textContent ?? '').trim()) return null
    node = node.previousSibling
  }
  return null
}

function removeComments(root: Node) {
  const walker = root.ownerDocument!.createTreeWalker(root, 128 /* SHOW_COMMENT */)
  const comments: Node[] = []
  while (walker.nextNode()) comments.push(walker.currentNode)
  for (const c of comments) c.parentNode?.removeChild(c)
}

function unwrap(el: Element) {
  el.replaceWith(...Array.from(el.childNodes))
}

function isBlank(el: Element): boolean {
  return !(el.textContent ?? '').replace(/[\s ​-‏]+/g, '')
}

function shiftHeadings(root: Element) {
  const headings = Array.from(root.querySelectorAll('h1,h2,h3,h4,h5,h6'))
  if (!headings.length) return
  const top = Math.min(...headings.map((h) => Number(HEADING.exec(h.tagName)![1])))
  for (const h of headings) {
    const level = Math.min(Number(HEADING.exec(h.tagName)![1]) - top + 2, MAX_HEADING)
    if (`H${level}` === h.tagName) continue
    const next = root.ownerDocument.createElement(`h${level}`)
    next.append(...Array.from(h.childNodes))
    h.replaceWith(next)
  }
}

/** Cleans the body of an already parsed document in place. */
export function cleanPastedBody(body: HTMLElement) {
  removeComments(body)
  for (const el of Array.from(body.querySelectorAll('*'))) {
    if (DROP.has(el.tagName.toUpperCase())) el.remove()
  }
  convertWordLists(body)

  for (const el of Array.from(body.querySelectorAll('*')) as HTMLElement[]) {
    const tag = el.tagName.toUpperCase()
    // Word's namespaced tags (<o:p>, <w:sdt>…) and <font> carry nothing worth keeping.
    if (tag.includes(':') || tag === 'FONT') {
      unwrap(el)
      continue
    }
    if (tag === 'A') {
      const href = el.getAttribute('href')?.trim() ?? ''
      if (!href || href.startsWith('#') || !isSafeLinkUrl(href)) {
        unwrap(el)
        continue
      }
    }
    const style = keptStyle(el)
    const keep = KEEP_ATTRS[tag] ?? []
    for (const attr of Array.from(el.attributes)) {
      if (!keep.includes(attr.name)) el.removeAttribute(attr.name)
    }
    if (style) el.setAttribute('style', style)
  }

  shiftHeadings(body)

  // Empty wrappers left behind (Word's bullet-font span around its typed marker), then empty
  // blocks (spacer paragraphs). Inner elements first, so emptied parents go too.
  for (const el of Array.from(body.querySelectorAll('span,b,strong,i,em,sub,sup')).reverse()) {
    if (!isBlank(el) || el.querySelector('br')) continue
    // A word space Word wrapped in its own span must stay a space.
    if (/[\s\u00a0]/.test(el.textContent ?? '')) el.replaceWith(' ')
    else el.remove()
  }
  for (const el of Array.from(body.querySelectorAll('p,h2,h3,h4,li,blockquote')).reverse()) {
    if (isBlank(el) && !el.querySelector('ul,ol')) el.remove()
  }
  for (const list of Array.from(body.querySelectorAll('ul,ol'))) {
    if (!list.children.length) list.remove()
  }

  const walker = body.ownerDocument.createTreeWalker(body, 4 /* SHOW_TEXT */)
  while (walker.nextNode()) {
    const t = walker.currentNode
    if (t.textContent?.includes(' ')) t.textContent = t.textContent.replace(/ /g, ' ')
  }
}

/** Cleans a pasted HTML string; `parse` defaults to the browser's DOMParser. */
export function cleanPastedHTML(
  html: string,
  parse: (html: string) => Document = (h) => new DOMParser().parseFromString(h, 'text/html'),
): string {
  const doc = parse(html)
  cleanPastedBody(doc.body)
  return doc.body.innerHTML
}
