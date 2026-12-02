import { describe, expect, it } from 'vitest'

import { ACTIONS, can, type Action, type MatrixUser } from '@/access/matrix'
import type { Scope } from '@/access/scope'

const superAdmin: MatrixUser = { id: 1, role: 'superAdmin' }
const editor: MatrixUser = { id: 10, role: 'editor', scopeNodes: [3] }
const engineer: MatrixUser = { ...editor, id: 11, capabilities: ['knowledgeEngineer'] }
const reviewer: MatrixUser = { id: 20, role: 'reviewer', supervisor: 10 }
const otherReviewer: MatrixUser = { id: 21, role: 'reviewer', supervisor: 12 }

const ALL: Scope = { all: true }
const EDITOR_SCOPE: Scope = { all: false, roots: [3] }
const IN = '/3/17/42/'
const OUT = '/9/10/'

type Row = [Action, MatrixUser, Scope, string | null, MatrixUser | null, boolean]

// Every action × role from docs/PLAN.md §8, in scope and out of it.
const rows: Row[] = [
  ...ACTIONS.flatMap((a): Row[] => [
    [a, superAdmin, ALL, OUT, otherReviewer, true],
    [a, { ...superAdmin, active: false }, ALL, IN, reviewer, false],
  ]),

  ['article.draft', editor, EDITOR_SCOPE, IN, null, true],
  ['article.draft', editor, EDITOR_SCOPE, OUT, null, false],
  ['article.draft', reviewer, EDITOR_SCOPE, IN, null, true],
  ['article.draft', reviewer, EDITOR_SCOPE, OUT, null, false],
  ['article.draft', reviewer, { all: false, roots: [] }, IN, null, false],

  ...(['article.publish', 'article.archive', 'article.feature', 'feedback.read'] as const).flatMap(
    (a): Row[] => [
      [a, editor, EDITOR_SCOPE, IN, null, true],
      [a, editor, EDITOR_SCOPE, OUT, null, false],
      [a, editor, EDITOR_SCOPE, null, null, false],
      [a, reviewer, EDITOR_SCOPE, IN, null, false],
    ],
  ),

  ['revision.approve', editor, EDITOR_SCOPE, IN, reviewer, true],
  ['revision.approve', editor, EDITOR_SCOPE, OUT, reviewer, false],
  ['revision.approve', editor, EDITOR_SCOPE, IN, otherReviewer, false],
  ['revision.approve', editor, EDITOR_SCOPE, IN, { ...reviewer, active: false }, false],
  ['revision.approve', editor, EDITOR_SCOPE, IN, null, false],
  ['revision.approve', reviewer, EDITOR_SCOPE, IN, reviewer, false],

  ['article.hardDelete', editor, EDITOR_SCOPE, IN, null, false],
  ['article.hardDelete', reviewer, EDITOR_SCOPE, IN, null, false],

  ['media.upload', editor, EDITOR_SCOPE, null, null, true],
  ['media.upload', reviewer, EDITOR_SCOPE, null, null, true],

  ['tree.propose', editor, EDITOR_SCOPE, OUT, null, true],
  ['tree.propose', reviewer, EDITOR_SCOPE, OUT, null, true],
  ['tree.minor', editor, EDITOR_SCOPE, IN, null, false],
  ['tree.minor', engineer, EDITOR_SCOPE, OUT, null, true],
  [
    'tree.minor',
    { ...reviewer, capabilities: ['knowledgeEngineer'] },
    EDITOR_SCOPE,
    IN,
    null,
    true,
  ],
  ['tree.major', engineer, EDITOR_SCOPE, IN, null, false],
  ['tree.major', editor, EDITOR_SCOPE, IN, null, false],

  ['site.manage', editor, EDITOR_SCOPE, IN, null, false],
  ['site.manage', engineer, EDITOR_SCOPE, IN, null, false],
  ['site.manage', reviewer, EDITOR_SCOPE, IN, null, false],

  ...ACTIONS.map((a): Row => [a, { ...editor, active: false }, EDITOR_SCOPE, IN, reviewer, false]),
  ...ACTIONS.map((a): Row => [a, { ...reviewer, active: false }, EDITOR_SCOPE, IN, null, false]),
]

describe('permission matrix', () => {
  it.each(rows)(
    '%s by %o (scope %o, node %s, submitter %o) → %s',
    (action, user, scope, nodePath, submitter, expected) => {
      expect(can(user, action, { scope, nodePath, submitter })).toBe(expected)
    },
  )

  it('signed-out callers can do nothing', () => {
    for (const a of ACTIONS) expect(can(null, a, { scope: ALL, nodePath: IN })).toBe(false)
  })

  it('covers every action for editors and reviewers', () => {
    const covered = new Set(rows.filter(([, u]) => u.role !== 'superAdmin').map(([a]) => a))
    expect([...ACTIONS].filter((a) => !covered.has(a))).toEqual([])
  })
})
