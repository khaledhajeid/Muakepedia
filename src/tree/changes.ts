/*
 * Change log and releases of the classification tree (methodology §12.2 step 5, §13.2–13.3,
 * Table 17 "ChangeLog": entity, version, change type, date, approver, reason). Pure
 * functions, shared by the collection hooks and the unit tests.
 */

export const CHANGE_TYPES = [
  'created',
  'updated',
  'moved',
  'statusChanged',
  'archived',
  'merged',
  'deleted',
  'linkAdded',
  'linkUpdated',
  'linkRemoved',
] as const
export type ChangeType = (typeof CHANGE_TYPES)[number]

export const ENTITIES = ['node', 'link'] as const
export type Entity = (typeof ENTITIES)[number]

/** §13.2, Table 20: releases are numbered `major.minor` (0.1 → 0.2 → 0.3 → 1.0). */
export const RELEASE_VERSION = /^\d+\.\d+$/

export const RELEASE_STATUSES = ['draft', 'published'] as const
export type ReleaseStatus = (typeof RELEASE_STATUSES)[number]

/** Numeric comparison, so 0.10 follows 0.9. Negative when `a` precedes `b`. */
export function compareVersions(a: string, b: string): number {
  const [aMajor, aMinor] = a.split('.').map(Number)
  const [bMajor, bMinor] = b.split('.').map(Number)
  return aMajor - bMajor || aMinor - bMinor
}

/** The card fields a change log entry records; derived fields (path, label, keys) are left out. */
export const NODE_CARD_FIELDS = [
  'nameAr',
  'nameEn',
  'synonymsAr',
  'alternatesEn',
  'definition',
  'definitionSource',
  'infoboxTemplate',
  'scope',
  'includes',
  'excludes',
  'justification',
  'sources',
  'level',
  'parent',
  'parentRelationType',
  'status',
  'activation',
  'treeVersion',
  'mergedInto',
] as const

export const LINK_FIELDS = ['from', 'to', 'type', 'note', 'date'] as const

export type Diff = Record<string, { from: unknown; to: unknown }>

type Doc = Record<string, unknown>

/** Reduces a stored value to what a reader compares: ids for relations, text for arrays of rows. */
function plain(value: unknown): unknown {
  if (value === undefined || value === '') return null
  if (Array.isArray(value)) {
    return value.map((row) => {
      if (row && typeof row === 'object') {
        const { id: _id, key: _key, ...rest } = row as Doc
        const values = Object.values(rest)
        return values.length === 1 ? values[0] : rest
      }
      return row
    })
  }
  if (value && typeof value === 'object' && 'id' in value) return (value as Doc).id
  return value
}

/** Fields whose value differs between two versions of a document. */
export function diffFields<T extends object>(
  prev: T | null | undefined,
  next: T | null | undefined,
  fields: readonly string[],
): Diff {
  const diff: Diff = {}
  for (const field of fields) {
    const from = prev ? plain((prev as Doc)[field]) : null
    const to = next ? plain((next as Doc)[field]) : null
    if (JSON.stringify(from) !== JSON.stringify(to)) diff[field] = { from, to }
  }
  return diff
}

/**
 * The headline of a node update, most significant first: a move (§12.4), a merge, an
 * archive, any other status change, else a card edit. The diff carries every field that changed.
 */
export function nodeUpdateType(diff: Diff): ChangeType {
  if (diff.parent || diff.level) return 'moved'
  if (diff.mergedInto?.to != null) return 'merged'
  if (diff.status?.to === 'archived') return 'archived'
  if (diff.status) return 'statusChanged'
  return 'updated'
}
