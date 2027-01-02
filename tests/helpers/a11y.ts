import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

/**
 * What axe leaves out or cannot judge (P5-03), read from the rendered page. Each line names the
 * WCAG criterion it answers for. `include` limits it to one part of the page, as it does axe;
 * the page's own width is always checked.
 */
function beyondAxe(include: string | null): string[] {
  const out: string[] = []
  const root = document.documentElement
  const part = include ? document.querySelector(include) : document.body
  if (!part) return [`nothing on the page matches ${include}`]
  const shown = (e: Element) => {
    const box = e.getBoundingClientRect()
    return box.width > 1 && box.height > 1 && getComputedStyle(e).visibility !== 'hidden'
  }
  const name = (e: Element) =>
    `${e.tagName.toLowerCase()}.${(e.getAttribute('class') ?? '').split(' ')[0]} «${(e.textContent ?? '').trim().slice(0, 30)}»`

  // 1.4.10: nothing but tables, equations and the like scrolls sideways.
  if (root.scrollWidth > root.clientWidth + 1)
    out.push(`1.4.10 page is ${root.scrollWidth}px wide in ${root.clientWidth}px`)

  // 1.3.1: Safari drops the list role of a list with no marker, unless the role is written.
  for (const list of part.querySelectorAll('ul:not([role]), ol:not([role])')) {
    if (shown(list) && !list.closest('nav') && getComputedStyle(list).listStyleType === 'none')
      out.push(`1.3.1 list without a marker needs role="list": ${name(list)}`)
  }

  // 2.5.3: a control's spoken name holds the words it shows.
  for (const control of part.querySelectorAll<HTMLElement>('a[aria-label], button[aria-label]')) {
    const words = control.innerText.replace(/[[\]]/g, '').trim()
    if (words && shown(control) && !control.getAttribute('aria-label')!.includes(words))
      out.push(`2.5.3 the name leaves out what it shows: ${name(control)}`)
  }

  // 1.4.1: a link inside text is told by more than a near colour (3:1 to the text, or an
  // underline at 3:1 to the paper). axe passes any underline, however faint.
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
  const luminance = (color: string) => {
    canvas.clearRect(0, 0, 1, 1)
    canvas.fillStyle = color
    canvas.fillRect(0, 0, 1, 1)
    const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map((v) => {
      const c = v / 255
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
  }
  const contrast = (a: string, b: string) => {
    const [x, y] = [luminance(a), luminance(b)]
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
  }
  /** The colour behind an element: the nearest ground painted under it (the colophon's is maroon). */
  const paper = (e: Element): string => {
    for (let at: Element | null = e; at; at = at.parentElement) {
      const ground = getComputedStyle(at).backgroundColor
      if (!/^rgba\(.*, 0\)$|^transparent$/.test(ground)) return ground
    }
    return getComputedStyle(root).backgroundColor
  }
  for (const link of part.querySelectorAll('p a, li a, dd a, figcaption a')) {
    const parent = link.parentElement!
    const around = [...parent.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent)
    if (around.join('').trim().length < 4 || !shown(link)) continue
    const style = getComputedStyle(link)
    const underlined =
      style.textDecorationLine.includes('underline') &&
      contrast(style.textDecorationColor, paper(link)) >= 3
    if (!underlined && contrast(style.color, getComputedStyle(parent).color) < 3)
      out.push(`1.4.1 link in text can't be told from it: ${name(link)}`)
  }

  // 3.1.2: a Latin passage (two words on, so not a name or a code) is marked, or an Arabic
  // voice reads it.
  const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const parent = walker.currentNode.parentElement!
    if (parent.closest('[lang="en"], [aria-hidden="true"], script, style, .katex, pre, code'))
      continue
    const latin = /[A-Za-z]{3,}[,.]? [A-Za-z&(].{0,20}/.exec(walker.currentNode.textContent ?? '')
    if (latin && shown(parent) && parent.closest('[lang]') === root)
      out.push(`3.1.2 no lang on «${latin[0].slice(0, 30)}»`)
  }
  return out
}

/** Fails the test on any WCAG 2.2 A/AA violation axe finds on the current page, or `beyondAxe`. */
export async function expectNoA11yViolations(
  page: Page,
  options: { include?: string; exclude?: string[] } = {},
) {
  let builder = new AxeBuilder({ page }).withTags([
    'wcag2a',
    'wcag2aa',
    'wcag21a',
    'wcag21aa',
    'wcag22aa',
  ])
  if (options.include) builder = builder.include(options.include)
  for (const selector of options.exclude ?? []) builder = builder.exclude(selector)
  const { violations } = await builder.analyze()
  expect([
    ...violations.map(
      (v) =>
        `${v.id} (${v.impact}): ${v.nodes.length} node(s) — ${v.help} — ${v.nodes[0]?.target.join(' ')}`,
    ),
    ...(await page.evaluate(beyondAxe, options.include ?? null)),
  ]).toEqual([])
}
