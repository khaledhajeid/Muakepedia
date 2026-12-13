import { type DisclosureGap, type Disclosures, disclosureGaps } from './credits'
import { hasHierarchy, meetsRelations, type RelationCounts } from './relations'
import { checkReferences, type LevelStandard } from './standards'

/*
 * The pre-publication quality checklist (P2-21; Doc 2 §13.1 and Appendix A, table 13). No
 * article is published before its sixteen items are met and the scientific editor has
 * signed it; the completed list is kept with the version it was signed for
 * (`article-checklists`).
 *
 * Items are checked by the server where the data exists (level, code, references, review,
 * disclosures, images, internal links, metadata) and attested by the editor where only a
 * person can judge (a definition, a reference read first hand, originality). Some attested
 * items become automatic as their data arrives: article relations (P2-24), terms (P2-26) and
 * dossiers (P2-27) are.
 */

/** Table 13's items, in its order. */
export const CHECKLIST_ITEMS = [
  'level',
  'code',
  'definition',
  'claimsSourced',
  'minReferences',
  'referencesConsulted',
  'originality',
  'terms',
  'novelty',
  'review',
  'disclosures',
  'media',
  'links',
  'metadata',
  'language',
  'signature',
] as const
export type ChecklistItem = (typeof CHECKLIST_ITEMS)[number]

/** Items the server checks. */
export const AUTO_ITEMS = [
  'level',
  'code',
  'minReferences',
  'terms',
  'review',
  'disclosures',
  'media',
  'links',
  'metadata',
] as const satisfies readonly ChecklistItem[]
export type AutoItem = (typeof AUTO_ITEMS)[number]

/**
 * Items the editor attests, each a checkbox in the article's `checklist` group. `links` is
 * both: the server checks internal links and the articles above and below (P2-24), the
 * editor external links. So is `terms`: the server checks that every term the body links to
 * is a published concept of the term base (P2-26), the editor that the wording is consistent
 * with it.
 */
export const ATTESTED_ITEMS = [
  'definition',
  'claimsSourced',
  'referencesConsulted',
  'originality',
  'terms',
  'novelty',
  'links',
  'language',
] as const satisfies readonly ChecklistItem[]
export type AttestedItem = (typeof ATTESTED_ITEMS)[number]

export type Attestations = Partial<Record<AttestedItem, boolean | null>>

/** What an automatic item found, for the editor to fix. */
export type AutoResult =
  | {
      item: 'level'
      ok: boolean
      /** A level is set. */
      level: boolean
      /** The primary dossier is approved for production (P2-27; Doc 1 §6.1). */
      dossier: boolean
    }
  | { item: 'code'; ok: boolean }
  | {
      item: 'minReferences'
      ok: boolean
      count: number
      min: number | null
      countOk: boolean
      tiersOk: boolean
      /** Level D: Arabic equivalents of the concepts it documents, one reference each. */
      equivalents: number
    }
  | { item: 'terms'; ok: boolean; linked: number; unregistered: number }
  | { item: 'review'; ok: boolean; excepted: boolean }
  | { item: 'disclosures'; ok: boolean; missing: DisclosureGap[] }
  | { item: 'media'; ok: boolean; incomplete: number }
  | {
      item: 'links'
      ok: boolean
      unpublished: number
      /** An upper or lower article is set. */
      hierarchy: boolean
      /** Links to other articles, and the standards' minimum (null: none). */
      relations: number
      minRelations: number | null
    }
  | { item: 'metadata'; ok: boolean; missing: MetadataField[] }

export const METADATA_FIELDS = ['titleAr', 'summary', 'primaryNode', 'authors'] as const
export type MetadataField = (typeof METADATA_FIELDS)[number]

/** An image as the checklist sees it: approved, with alt text, credit and licence. */
export type MediaFacts = {
  status?: string | null
  alt?: string | null
  credit?: string | null
  license?: string | null
}

/** Everything the automatic items need, gathered by the server (`src/editorial/loadChecklist.ts`). */
export type ChecklistFacts = {
  level: boolean
  /** The article's primary dossier is past the production gate (P2-27). */
  dossier: boolean
  code: boolean
  /** The level's standard, or null when the article has no level. */
  standard: Pick<LevelStandard, 'minReferences' | 'tierRule'> | null
  /** Source tier of each listed reference. */
  tiers: (string | null)[]
  /** Level D: Arabic equivalents of the concepts the article documents (already in `standard`). */
  equivalents?: number
  /** Concepts the body links to, and how many of them aren't active in the term base. */
  terms?: { linked: number; unregistered: number }
  /** Counting only reviews independent of the authors (src/editorial/authorship.ts). */
  reviewMet: boolean
  excepted: boolean
  disclosures: Disclosures | null
  /** The lead image and every image the body shows; missing ones as null. */
  media: (MediaFacts | null)[]
  /** Articles the body links to that readers can't see now. */
  unpublishedLinks: number
  /** Links to other articles not archived or withdrawn, as this article sees them. */
  relations: RelationCounts
  minRelations: number | null
  missingMetadata: MetadataField[]
}

const filled = (value: string | null | undefined) => Boolean(value?.trim())

export const mediaComplete = (m: MediaFacts | null) =>
  m != null && m.status === 'approved' && filled(m.alt) && filled(m.credit) && filled(m.license)

export function autoChecks(facts: ChecklistFacts): AutoResult[] {
  const refs = facts.standard
    ? checkReferences(facts.standard, facts.tiers as Parameters<typeof checkReferences>[1])
    : { count: false, tiers: false }
  const incomplete = facts.media.filter((m) => !mediaComplete(m)).length
  const gaps = disclosureGaps(facts.disclosures)
  return [
    { item: 'level', ok: facts.level && facts.dossier, level: facts.level, dossier: facts.dossier },
    { item: 'code', ok: facts.code },
    {
      item: 'minReferences',
      ok: refs.count && refs.tiers,
      count: facts.tiers.length,
      min: facts.standard?.minReferences ?? null,
      countOk: refs.count,
      tiersOk: refs.tiers,
      equivalents: facts.equivalents ?? 0,
    },
    {
      item: 'terms',
      ok: (facts.terms?.unregistered ?? 0) === 0,
      linked: facts.terms?.linked ?? 0,
      unregistered: facts.terms?.unregistered ?? 0,
    },
    {
      item: 'review',
      ok: facts.reviewMet || facts.excepted,
      excepted: !facts.reviewMet && facts.excepted,
    },
    { item: 'disclosures', ok: gaps.length === 0, missing: gaps },
    { item: 'media', ok: incomplete === 0, incomplete },
    {
      item: 'links',
      ok: facts.unpublishedLinks === 0 && meetsRelations(facts.relations, facts.minRelations),
      unpublished: facts.unpublishedLinks,
      hierarchy: hasHierarchy(facts.relations),
      relations: facts.relations.total,
      minRelations: facts.minRelations,
    },
    { item: 'metadata', ok: facts.missingMetadata.length === 0, missing: facts.missingMetadata },
  ]
}

/** The attested items not yet ticked, in table order. */
export const unattested = (attested: Attestations | null | undefined): AttestedItem[] =>
  ATTESTED_ITEMS.filter((item) => attested?.[item] !== true)

/**
 * The items a publication still lacks, in table order: automatic ones that fail, attested
 * ones not ticked, and the signature.
 */
export function missingItems(
  auto: AutoResult[],
  attested: Attestations | null | undefined,
  signed: boolean,
): ChecklistItem[] {
  const failing = new Set<ChecklistItem>(auto.filter((r) => !r.ok).map((r) => r.item))
  for (const item of unattested(attested)) failing.add(item)
  if (!signed) failing.add('signature')
  return CHECKLIST_ITEMS.filter((item) => failing.has(item))
}

/** How an item is checked, as the record keeps it. */
export const methodOf = (item: ChecklistItem): 'auto' | 'attested' | 'both' | 'signed' =>
  item === 'signature'
    ? 'signed'
    : (AUTO_ITEMS as readonly string[]).includes(item) &&
        (ATTESTED_ITEMS as readonly string[]).includes(item)
      ? 'both'
      : (AUTO_ITEMS as readonly string[]).includes(item)
        ? 'auto'
        : 'attested'
