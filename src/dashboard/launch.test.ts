import { describe, expect, it } from 'vitest'

import { dossiersOf, LAUNCH_ITEMS, type LaunchFacts, launchResults } from './launch'

const ready: LaunchFacts = {
  articles: 4,
  reviewed: 3,
  excepted: 1,
  checklist: { met: 4, of: 4 },
  terms: { met: 9, of: 9 },
  dossiers: 1,
  framework: true,
  policy: true,
  about: true,
}
const missing = (facts: Partial<LaunchFacts>) =>
  launchResults({ ...ready, ...facts })
    .filter((r) => !r.ok)
    .map((r) => r.item)

describe('launchResults (Doc 2 §15)', () => {
  it('is met when every condition is, an exception counting as a labelled review', () => {
    expect(missing({})).toEqual([])
    expect(launchResults(ready).find((r) => r.item === 'reviews')?.count).toEqual({ met: 4, of: 4 })
  })

  it('meets nothing on an empty encyclopedia: none published is not all reviewed', () => {
    const none = { met: 0, of: 0 }
    expect(
      missing({
        articles: 0,
        reviewed: 0,
        excepted: 0,
        checklist: none,
        terms: none,
        dossiers: 0,
        framework: false,
        policy: false,
        about: false,
      }),
    ).toEqual([...LAUNCH_ITEMS])
  })

  it('names what one record short leaves unmet', () => {
    expect(missing({ excepted: 0 })).toEqual(['reviews'])
    expect(missing({ checklist: { met: 3, of: 4 } })).toEqual(['checklists'])
    expect(missing({ terms: { met: 8, of: 9 } })).toEqual(['terms'])
    expect(missing({ framework: false })).toEqual(['framework'])
  })
})

it('dossiersOf: each dossier once, articles without one left out', () => {
  expect(
    dossiersOf([
      { id: 1, primaryDossier: 7 },
      { id: 2, primaryDossier: { id: 7 } },
      { id: 3, primaryDossier: null },
      { id: 4, primaryDossier: 8 },
    ]),
  ).toEqual([7, 8])
})
