import type { LiveRow, Quality } from './indicators'

/*
 * The launch content gate (P6-07; Doc 2 §15): what must be true of the encyclopedia's content
 * before it opens to the public, worked out from what is published. What no query can tell
 * (invented figures, names used without consent, filler text) is left to a person, and the
 * widget says so.
 */

/** §15's conditions a query can answer, in the order the widget lists them. */
export const LAUNCH_ITEMS = [
  'articles',
  'reviews',
  'checklists',
  'dossier',
  'terms',
  'framework',
  'policy',
  'about',
] as const
export type LaunchItem = (typeof LAUNCH_ITEMS)[number]

export type LaunchFacts = {
  /** Articles readers see, and how many of them meet their level's minimum review. */
  articles: number
  reviewed: number
  /** Below the minimum but published by a recorded exception: their page says the review they had. */
  excepted: number
  checklist: Quality['checklist']
  terms: Quality['terms']
  /** Dossiers past the production gate with at least one article readers see. */
  dossiers: number
  /** The theoretical framework and the editorial policy are published, and the about page is written. */
  framework: boolean
  policy: boolean
  about: boolean
}

export type LaunchResult = {
  item: LaunchItem
  ok: boolean
  /** Out of how many, where the condition is about every record; null for a yes or no. */
  count: { met: number; of: number } | null
}

/** A condition about every published record isn't met by there being none. */
const every = (met: number, of: number) => ({ ok: of > 0 && met === of, count: { met, of } })
const yes = (ok: boolean) => ({ ok, count: null })

export function launchResults(f: LaunchFacts): LaunchResult[] {
  const by: Record<LaunchItem, Omit<LaunchResult, 'item'>> = {
    articles: yes(f.articles > 0),
    // §15.1: the minimum review, or published with the review it had stated on its page.
    reviews: every(f.reviewed + f.excepted, f.articles),
    checklists: every(f.checklist.met, f.checklist.of),
    dossier: yes(f.dossiers > 0),
    // §15.3 asks for a working term base, and §7.2 for a source behind every term in it.
    terms: every(f.terms.met, f.terms.of),
    framework: yes(f.framework),
    policy: yes(f.policy),
    about: yes(f.about),
  }
  return LAUNCH_ITEMS.map((item) => ({ item, ...by[item] }))
}

/** The distinct primary dossiers of the articles readers see. */
export const dossiersOf = (rows: (Pick<LiveRow, 'id'> & { primaryDossier?: unknown })[]) => [
  ...new Set(
    rows.flatMap(({ primaryDossier: d }) => {
      const id = typeof d === 'object' && d ? (d as { id: number }).id : d
      return typeof id === 'number' ? [id] : []
    }),
  ),
]
