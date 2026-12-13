import { describe, expect, it } from 'vitest'

import { selectionFrom } from '@/editorial/standards'

import {
  canMoveDossier,
  DEFAULT_SELECTION,
  inProduction,
  nextDossierVersion,
  type Scores,
  sectionGaps,
  standingOf,
  statusAfter,
  weightedScore,
} from './rules'

const all = (n: number): Scores => ({
  significance: n,
  arabicNeed: n,
  currency: n,
  terminology: n,
  feasibility: n,
  outreach: n,
})

describe('research dossiers (P2-27)', () => {
  it('moves forward one step at a time; rejected is final', () => {
    expect(canMoveDossier('proposed', 'approvedForSelection')).toBe(true)
    expect(canMoveDossier('proposed', 'building')).toBe(false)
    expect(canMoveDossier('building', 'inProduction')).toBe(false)
    expect(canMoveDossier('complete', 'updating')).toBe(true)
    expect(canMoveDossier('updating', 'complete')).toBe(true)
    expect(canMoveDossier('inProduction', 'building')).toBe(false)
    expect(canMoveDossier('rejected', 'proposed')).toBe(false)
  })

  it('weights each score as a share of 5 (Doc 1 §7.2)', () => {
    expect(weightedScore(all(5), DEFAULT_SELECTION.weights)).toBe(100)
    expect(weightedScore(all(1), DEFAULT_SELECTION.weights)).toBe(20)
    // 4/5·20 + 4/5·20 + 3/5·15 + 5/5·20 + 2/5·15 + 1/5·10 = 16+16+9+20+6+2
    expect(
      weightedScore(
        {
          significance: 4,
          arabicNeed: 4,
          currency: 3,
          terminology: 5,
          feasibility: 2,
          outreach: 1,
        },
        DEFAULT_SELECTION.weights,
      ),
    ).toBe(69)
  })

  it('selects with enough assessors, the threshold and no weak criterion', () => {
    const one = standingOf([all(4)], DEFAULT_SELECTION)
    expect(one).toMatchObject({ count: 1, score: 80, enoughAssessors: false, meets: false })

    const two = standingOf([all(4), all(3)], DEFAULT_SELECTION)
    expect(two).toMatchObject({ count: 2, score: 70, meets: true })

    const low = standingOf([all(3), all(3)], DEFAULT_SELECTION)
    expect(low).toMatchObject({ score: 60, meetsThreshold: false, meets: false })

    const weak = standingOf(
      [
        { ...all(5), outreach: 1 },
        { ...all(5), outreach: 2 },
      ],
      DEFAULT_SELECTION,
    )
    expect(weak.lowest).toEqual({ criterion: 'outreach', mean: 1.5 })
    expect(weak).toMatchObject({ meetsThreshold: true, meetsCriteria: false, meets: false })
  })

  it('reads the selection model from the settings, else the documents', () => {
    expect(selectionFrom(null)).toEqual(DEFAULT_SELECTION)
    const saved = selectionFrom({
      updatedAt: '2027-01-01',
      selectionThreshold: 70,
      selectionWeights: { outreach: 5, significance: 25 },
    })
    expect(saved.threshold).toBe(70)
    expect(saved.weights.outreach).toBe(5)
    expect(saved.minAssessors).toBe(2)
  })

  it('needs the seven sections to be approved for production', () => {
    expect(sectionGaps({ rationale: 'لماذا', scope: 'ما يشمله', field: 1 })).toEqual([
      'exclusions',
      'scientificMap',
      'researchQuestions',
      'terminologyMap',
      'encyclopedicPlan',
      'productionPlan',
    ])
  })

  it('takes the dossier through the gate the decision opens', () => {
    expect(statusAfter('selection', 'approve')).toBe('approvedForSelection')
    expect(statusAfter('selection', 'reject')).toBe('rejected')
    expect(statusAfter('selection', 'defer')).toBeNull()
    expect(statusAfter('production', 'approve')).toBe('approvedForProduction')
    expect(statusAfter('production', 'reject')).toBeNull()
  })

  it('versions a completed dossier and lets its articles be published', () => {
    expect(nextDossierVersion(null)).toBe('1.0')
    expect(nextDossierVersion('1.0')).toBe('1.1')
    expect(inProduction('inProduction')).toBe(true)
    expect(inProduction('building')).toBe(false)
  })
})
