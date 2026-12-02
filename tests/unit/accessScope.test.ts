import { describe, expect, it } from 'vitest'

import {
  childPath,
  inScope,
  inSubtree,
  isNodePath,
  parseNodePath,
  resolveScope,
  reviewerOfEditor,
  scopeRootIds,
  scopeWhere,
  toNodePath,
  type ScopedUser,
} from '@/access/scope'

const editor: ScopedUser = { id: 10, role: 'editor', active: true, scopeNodes: [3, { id: 9 }, 3] }
const reviewer: ScopedUser = { id: 20, role: 'reviewer', active: true, supervisor: 10 }
const load = (users: ScopedUser[]) => async (id: number) => users.find((u) => u.id === id) ?? null

/** Mirrors Postgres `contains` (ILIKE %v%) for a `Where` built by scopeWhere. */
function matches(where: ReturnType<typeof scopeWhere>, path: string): boolean {
  if (where === false) return false
  const clauses = 'or' in where ? (where.or as (typeof where)[]) : [where]
  return clauses.some((c) => path.includes((c.path as { contains: string }).contains))
}

describe('node paths', () => {
  it('round-trips ids and builds child paths', () => {
    expect(toNodePath([3, 17, 42])).toBe('/3/17/42/')
    expect(parseNodePath('/3/17/42/')).toEqual([3, 17, 42])
    expect(childPath('/3/17/', 42)).toBe('/3/17/42/')
  })

  it.each(['', '/', '3/17/', '/3/17', '/3//17/', '/a/', '/3/-1/', null, 7])(
    'rejects malformed path %j',
    (p) => {
      expect(isNodePath(p)).toBe(false)
    },
  )

  it('refuses invalid ids', () => {
    expect(() => toNodePath([])).toThrow()
    expect(() => toNodePath([0])).toThrow()
    expect(() => toNodePath([1.5])).toThrow()
  })
})

describe('subtree checks', () => {
  it.each([
    ['/3/', 3, true],
    ['/3/17/42/', 3, true],
    ['/3/17/42/', 17, true],
    ['/3/17/42/', 42, true],
    ['/33/17/', 3, false],
    ['/13/', 3, false],
    ['/1/3/', 33, false],
    ['/9/10/', 3, false],
    [null, 3, false],
    ['3/17', 3, false],
  ] as const)('%s inside subtree of %i → %s', (path, root, expected) => {
    expect(inSubtree(path, root)).toBe(expected)
  })

  it('unions several scope roots and dedupes them', () => {
    expect(scopeRootIds(editor.scopeNodes)).toEqual([3, 9])
    expect(inScope('/9/10/', [3, 9])).toBe(true)
    expect(inScope('/5/', [3, 9])).toBe(false)
    expect(inScope('/5/', [])).toBe(false)
  })

  it('the database filter agrees with the in-memory check', () => {
    const paths = ['/3/', '/3/17/42/', '/33/', '/13/3/', '/9/10/', '/5/', '/1/93/']
    for (const roots of [[3], [3, 9], [93], []]) {
      const where = scopeWhere(roots)
      for (const p of paths) expect(matches(where, p)).toBe(inScope(p, roots))
    }
    expect(scopeWhere([])).toBe(false)
    expect(scopeWhere([3], 'primaryNode.path')).toEqual({ 'primaryNode.path': { contains: '/3/' } })
  })
})

describe('reviewerOfEditor', () => {
  it.each([
    [reviewer, 10, true],
    [{ ...reviewer, supervisor: { id: 10 } }, 10, true],
    [reviewer, 11, false],
    [{ ...reviewer, active: false }, 10, false],
    [{ ...reviewer, role: 'editor' as const }, 10, false],
    [{ ...reviewer, supervisor: null }, 10, false],
    [null, 10, false],
  ])('case %#', (r, editorId, expected) => {
    expect(reviewerOfEditor(r, editorId)).toBe(expected)
  })
})

describe('resolveScope', () => {
  it('super admin sees everything', async () => {
    expect(await resolveScope({ id: 1, role: 'superAdmin' }, load([]))).toEqual({ all: true })
  })

  it('editor gets their roots', async () => {
    expect(await resolveScope(editor, load([]))).toEqual({ all: false, roots: [3, 9] })
  })

  it('reviewer inherits the active supervising editor’s roots', async () => {
    expect(await resolveScope(reviewer, load([editor]))).toEqual({ all: false, roots: [3, 9] })
  })

  it.each([
    ['no supervisor', { ...reviewer, supervisor: null }, [editor]],
    ['supervisor missing', reviewer, []],
    ['supervisor deactivated', reviewer, [{ ...editor, active: false }]],
    ['supervisor is not an editor', reviewer, [{ ...editor, role: 'reviewer' as const }]],
    ['reviewer deactivated', { ...reviewer, active: false }, [editor]],
  ])('reviewer has no scope when %s', async (_, r, users) => {
    expect(await resolveScope(r, load(users))).toEqual({ all: false, roots: [] })
  })

  it('signed-out and deactivated users have no scope', async () => {
    expect(await resolveScope(null, load([]))).toEqual({ all: false, roots: [] })
    expect(await resolveScope({ ...editor, active: false }, load([]))).toEqual({
      all: false,
      roots: [],
    })
  })
})
