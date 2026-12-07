import { MINOR_LEVELS, type Level } from './rules'

/*
 * Node proposals (methodology §12–13; PLAN §2, §7, §8): every change to the tree is a
 * formal request on the 12-field form (§12.1), routed as minor or major (§12.3, Table 19)
 * and taken through six steps (§12.2, Table 18):
 *
 *   1. submitter      submits the form; it is registered with a number and a date
 *   2. KE lead        checks completeness, duplication and the proposed code
 *   3. KE lead        consults a specialist in the field when needed (an outside one if
 *                     there is none in the team)
 *   4. by category    decides: minor → the knowledge-engineering lead, leadership notified;
 *                     major → scientific leadership
 *   5. content & data carries it out in the tree: card, change log, release
 *   6. KE lead        tells the submitter the decision and its reasons
 *
 * Pure functions, shared by the collection, the admin panel and the unit tests.
 */

/** What a proposal asks for: Table 19's examples, grouped by what they do to the tree. */
export const PROPOSAL_KINDS = [
  'create',
  'update',
  'move',
  'merge',
  'archive',
  'link',
  'other',
] as const
export type ProposalKind = (typeof PROPOSAL_KINDS)[number]

export const PROPOSAL_STATUSES = [
  'submitted',
  'returned',
  'screened',
  'approved',
  'rejected',
  'implemented',
  'withdrawn',
] as const
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number]

/** Requests still waiting on someone. */
export const OPEN_PROPOSAL_STATUSES: ProposalStatus[] = [
  'submitted',
  'returned',
  'screened',
  'approved',
]

/** The submitter may still change the form: before screening, or after it was returned. */
export const EDITABLE_STATUSES: ProposalStatus[] = ['submitted', 'returned']

export const CATEGORIES = ['minor', 'major'] as const
export type Category = (typeof CATEGORIES)[number]

/** Kinds whose approved change the system carries out itself at step 5. */
export const AUTO_IMPLEMENTED: ProposalKind[] = ['create', 'link']

/** The fields that, on an update, change a node's scope rather than refine it (Table 19). */
const SCOPE_FIELDS = ['scope', 'includes', 'excludes'] as const

const isMinorLevel = (level: Level | null | undefined) =>
  level != null && MINOR_LEVELS.includes(level)

const filled = (value: unknown): boolean =>
  Array.isArray(value)
    ? value.length > 0
    : typeof value === 'string'
      ? value.trim() !== ''
      : value != null

/** The form as the rules read it; relationships may be ids or populated documents. */
export type ProposalForm = {
  kind?: ProposalKind | null
  /** For every kind but `create` and `other`: the node the change is about. */
  target?: unknown
  /** The level the node has (the target's) or will have (create). */
  level?: Level | null
  nameAr?: string | null
  nameEn?: string | null
  synonymsAr?: unknown[] | null
  definition?: string | null
  scope?: string | null
  includes?: unknown[] | null
  excludes?: unknown[] | null
  proposedCode?: string | null
  parent?: unknown
  parentRelationType?: string | null
  mergeInto?: unknown
  relations?: unknown[] | null
  sources?: unknown[] | null
  justification?: string | null
  expectedMaterial?: string | null
}

/**
 * Table 19. Major (scientific leadership): creating, merging or deleting a domain, field or
 * discipline (L1–L3); moving a node; anything that is not a node or a link (an axis, a
 * research unit, a classification rule, a code). Minor (knowledge-engineering lead, leadership
 * notified): adding a branch or topic (L4/L5) under an existing discipline, a synonym, a
 * better definition that keeps the scope, a knowledge link.
 *
 * Merging and moving are major at every level: they rewrite where material sits (§12.4) and
 * only leadership may change a node's parent. Changing what an L4/L5 node covers (its scope,
 * inclusions or exclusions) is major too, since Table 19 allows only definitions "without
 * changing the scope". An unknown level counts as major.
 */
export function proposalCategory(form: ProposalForm): Category {
  switch (form.kind) {
    case 'link':
      return 'minor'
    case 'create':
    case 'archive':
      return isMinorLevel(form.level) ? 'minor' : 'major'
    case 'update':
      return isMinorLevel(form.level) && !SCOPE_FIELDS.some((f) => filled(form[f]))
        ? 'minor'
        : 'major'
    default:
      return 'major'
  }
}

export type FormField = Exclude<keyof ProposalForm, 'level'> | 'level'

/**
 * Step 2's completeness check: the fields the form still lacks for its kind. A new node
 * needs the whole card (§12.1, 1–12, of which inclusions, exclusions and relations may be
 * empty); a change needs the node it is about, what it changes, and why.
 */
export function missingFields(form: ProposalForm): FormField[] {
  const need: FormField[] = ['justification']
  switch (form.kind) {
    case 'create':
      need.push('nameAr', 'nameEn', 'level', 'definition', 'scope', 'proposedCode', 'sources')
      need.push('expectedMaterial')
      if (form.level && form.level !== 'L1') need.push('parent', 'parentRelationType')
      break
    case 'update': {
      need.push('target')
      const changes: FormField[] = ['nameAr', 'nameEn', 'synonymsAr', 'definition', ...SCOPE_FIELDS]
      if (!changes.some((f) => filled(form[f as keyof ProposalForm]))) need.push('definition')
      break
    }
    case 'move':
      need.push('target', 'parent', 'parentRelationType')
      break
    case 'merge':
      need.push('target', 'mergeInto')
      break
    case 'archive':
      need.push('target')
      break
    case 'link':
      need.push('target', 'relations')
      break
    case 'other':
      break
    default:
      need.unshift('kind')
  }
  return [...new Set(need)].filter((f) => !filled(form[f as keyof ProposalForm]))
}

/** Who acts on a request. One person may hold several parts, within the limits below. */
export type Party = 'submitter' | 'screener' | 'decider' | 'implementer'

export const PROPOSAL_TRANSITIONS: Record<
  Party,
  Partial<Record<ProposalStatus, ProposalStatus[]>>
> = {
  submitter: {
    submitted: ['withdrawn'],
    returned: ['submitted', 'withdrawn'],
    screened: ['withdrawn'],
  },
  screener: { submitted: ['screened', 'returned'], screened: ['returned'] },
  decider: { screened: ['approved', 'rejected'] },
  implementer: { approved: ['implemented'] },
}

export type Actor = {
  id: number
  superAdmin: boolean
  knowledgeEngineer: boolean
}

/**
 * The parts `actor` holds on a request. Screening and deciding belong to the knowledge
 * engineer (deciding a major one to the Super Admin, i.e. leadership), and never to the
 * person who submitted it, unless they are leadership themselves; carrying out an approved
 * change belongs to whoever holds that category's authority.
 */
export function partiesOf(actor: Actor, submitter: number | null, category: Category): Party[] {
  const own = actor.id === submitter
  const tree = actor.superAdmin || actor.knowledgeEngineer
  const authority = category === 'major' ? actor.superAdmin : tree
  const parties: Party[] = []
  if (own) parties.push('submitter')
  if (tree && (!own || actor.superAdmin)) parties.push('screener')
  if (authority && (!own || actor.superAdmin)) parties.push('decider')
  if (authority) parties.push('implementer')
  return parties
}

export function canMove(parties: Party[], from: ProposalStatus, to: ProposalStatus): boolean {
  return parties.some((p) => PROPOSAL_TRANSITIONS[p][from]?.includes(to))
}

export type StepState = 'done' | 'current' | 'waiting' | 'skipped' | 'stopped'

/**
 * Where a request stands on Table 18's six steps, for the panel. Consultation (3) is
 * optional: once past it, it shows as done when one was recorded, skipped otherwise.
 * Step 6 (telling the submitter) is done when the request closes, since the server emails
 * them then.
 */
export function stepStates(status: ProposalStatus, consulted: boolean): StepState[] {
  const past3: StepState = consulted ? 'done' : 'skipped'
  switch (status) {
    case 'submitted':
      return ['done', 'current', 'waiting', 'waiting', 'waiting', 'waiting']
    case 'returned':
      return ['current', 'waiting', 'waiting', 'waiting', 'waiting', 'waiting']
    case 'screened':
      return ['done', 'done', consulted ? 'done' : 'current', 'current', 'waiting', 'waiting']
    case 'approved':
      return ['done', 'done', past3, 'done', 'current', 'waiting']
    case 'rejected':
      return ['done', 'done', past3, 'done', 'skipped', 'done']
    case 'implemented':
      return ['done', 'done', past3, 'done', 'done', 'done']
    case 'withdrawn':
      return ['done', 'stopped', 'stopped', 'stopped', 'stopped', 'stopped']
  }
}
