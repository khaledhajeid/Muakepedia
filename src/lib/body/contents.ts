/**
 * An article's table of contents (P3-08): its section headings, nested by level, then the
 * apparatus that closes the text (notes, references) when the article has them.
 */

import type { Heading } from './outline'

export type ContentsEntry = { id: string; text: string; children: ContentsEntry[] }

/** Body headings needed before an article shows its contents. */
export const MIN_CONTENTS_HEADINGS = 2

/** Nests flat headings: a heading belongs under the nearest higher-level one before it. */
export function nestHeadings(headings: Heading[]): ContentsEntry[] {
  const root: ContentsEntry[] = []
  const stack: { level: number; entry: ContentsEntry }[] = []
  for (const h of headings) {
    const entry: ContentsEntry = { id: h.id, text: h.text, children: [] }
    while (stack.length && stack[stack.length - 1].level >= h.level) stack.pop()
    ;(stack.length ? stack[stack.length - 1].entry.children : root).push(entry)
    stack.push({ level: h.level, entry })
  }
  return root
}

/** The contents, or none when the text has too few sections to need them. */
export function contentsOf(
  headings: Heading[],
  apparatus: { id: string; text: string; present: boolean }[],
): ContentsEntry[] {
  if (headings.length < MIN_CONTENTS_HEADINGS) return []
  return [
    ...nestHeadings(headings),
    ...apparatus.filter((a) => a.present).map(({ id, text }) => ({ id, text, children: [] })),
  ]
}

/** Every anchor of the contents, in reading order. */
export const contentsIds = (entries: ContentsEntry[]): string[] =>
  entries.flatMap((e) => [e.id, ...contentsIds(e.children)])
