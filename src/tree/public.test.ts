import { describe, expect, it } from 'vitest'

import { ar } from '@/i18n/ar'

import {
  ancestry,
  buildTree,
  flatten,
  matchNodes,
  pageLinks,
  pathIds,
  type PublicNode,
  subtreeCounts,
} from './public'

const node = (id: number, level: PublicNode['level'], parent: number | null, extra = {}) =>
  ({
    id,
    code: `MAK-${String.fromCharCode(64 + id).repeat(3)}`,
    nameAr: `عقدة ${id}`,
    nameEn: `Node ${id}`,
    level,
    parent,
    synonyms: [],
    count: 0,
    ...extra,
  }) as PublicNode

describe('subtreeCounts', () => {
  it('counts each article at its node and every ancestor', () => {
    const paths = new Map([
      [1, '/1/'],
      [2, '/1/2/'],
      [3, '/1/2/3/'],
      [4, '/4/'],
    ])
    const counts = subtreeCounts([3, 3, 2, 4, null], paths)
    expect(Object.fromEntries(counts)).toEqual({ 1: 3, 2: 3, 3: 2, 4: 1 })
  })

  it('counts a node with no known path at itself', () => {
    expect(Object.fromEntries(subtreeCounts([9], new Map()))).toEqual({ 9: 1 })
  })

  it('reads ids from a path', () => {
    expect(pathIds('/3/17/42/')).toEqual([3, 17, 42])
    expect(pathIds(null)).toEqual([])
  })
})

describe('buildTree', () => {
  const nodes = [
    node(3, 'L2', 1),
    node(1, 'L1', null),
    node(2, 'L2', 1),
    node(5, 'L3', 2),
    node(6, 'L3', 9), // parent not public
    node(4, 'L1', null),
  ]

  it('nests nodes under their parents in entry order and drops orphans', () => {
    const tree = buildTree(nodes)
    expect(tree.map((b) => b.id)).toEqual([1, 4])
    expect(tree[0].children.map((b) => b.id)).toEqual([2, 3])
    expect(tree[0].children[0].children.map((b) => b.id)).toEqual([5])
    expect(flatten(tree).map((b) => b.id)).toEqual([1, 2, 5, 3, 4])
  })

  it('names the ancestors domain first', () => {
    const byId = new Map(nodes.map((n) => [n.id, n]))
    expect(ancestry(byId.get(5)!, byId).map((n) => n.id)).toEqual([1, 2])
    expect(ancestry(byId.get(1)!, byId)).toEqual([])
  })
})

describe('matchNodes', () => {
  const nodes = [
    node(1, 'L1', null, { nameAr: 'العلوم الطبيعية', nameEn: 'Natural Sciences' }),
    node(2, 'L2', 1, { nameAr: 'الفيزياء', synonyms: ['علم الطبيعة'] }),
    node(3, 'L2', 1, { nameAr: 'الكيمياء', code: 'MAK-CHM' }),
  ]

  it('matches Arabic names across spelling variants, synonyms, English and codes', () => {
    expect(matchNodes(nodes, 'الفيزياء').map((n) => n.id)).toEqual([2])
    expect(matchNodes(nodes, 'الطَّبيع').map((n) => n.id)).toEqual([1, 2])
    expect(matchNodes(nodes, 'natural').map((n) => n.id)).toEqual([1])
    expect(matchNodes(nodes, 'mak-chm').map((n) => n.id)).toEqual([3])
    expect(matchNodes(nodes, 'العلوم الطبيعية').map((n) => n.id)).toEqual([1])
  })

  it('matches nothing for a blank filter', () => {
    expect(matchNodes(nodes, '  ')).toEqual([])
  })
})

describe('counts in Arabic', () => {
  it('agrees the noun with the number', () => {
    expect([1, 2, 3, 10, 11, 100, 103].map(ar.counts.articles)).toEqual([
      'مقالة واحدة',
      'مقالتان',
      '٣ مقالات',
      '١٠ مقالات',
      '١١ مقالة',
      '١٠٠ مقالة',
      '١٠٣ مقالات',
    ])
    expect(ar.counts.domains(7)).toBe('٧ مجالات')
    expect(ar.counts.nodes(30)).toBe('٣٠ مدخلًا')
  })
})

describe('pageLinks', () => {
  const nodes = [node(1, 'L1', null), node(2, 'L2', 1), node(3, 'L2', 1), node(4, 'L1', null)]
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const order = new Map(nodes.map((n, i) => [n.id, i]))

  it('lists its own and symmetric links apart from directional links made to it', () => {
    const { links, linkedFrom } = pageLinks(
      2,
      [
        { from: 2, to: 4, type: 'applied', note: ' تطبيق ' },
        { from: 3, to: 2, type: 'thematic' },
        { from: 4, to: 2, type: 'foundational' },
        { from: 2, to: 9, type: 'associative' }, // other end not public
      ],
      byId,
      order,
    )
    expect(links.map((l) => [l.node.id, l.type, l.note])).toEqual([
      [4, 'applied', 'تطبيق'],
      [3, 'thematic', null],
    ])
    expect(linkedFrom.map((l) => [l.node.id, l.type])).toEqual([[4, 'foundational']])
  })

  it('orders by link type, then reading order', () => {
    const { links } = pageLinks(
      1,
      [
        { from: 1, to: 4, type: 'associative' },
        { from: 1, to: 3, type: 'methodological' },
        { from: 1, to: 2, type: 'methodological' },
      ],
      byId,
      order,
    )
    expect(links.map((l) => l.node.id)).toEqual([2, 3, 4])
  })
})
