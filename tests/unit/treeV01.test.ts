import { describe, expect, it } from 'vitest'

import { normalizeArabic as arabicKey } from '@/lib/arabicNormalize'
import {
  LINK_TYPES,
  linkIssues,
  NO_REVERSE_LINKS,
  NODE_CODE,
  placementIssues,
  type Level,
} from '@/tree/rules'
import { V01_CODES, V01_LINKS, V01_NODES } from '@/tree/v01'

const byCode = new Map(V01_NODES.map((n) => [n.code, n]))

describe('tree v0.1 (methodology §5, §6, §8)', () => {
  it('has the seven domains of Table 9 and the 23 fields of §6', () => {
    const domains = V01_NODES.filter((n) => n.level === 'L1').map((n) => n.code)
    expect(domains).toEqual([
      'MAK-NSC',
      'MAK-ENG',
      'MAK-CIS',
      'MAK-HMS',
      'MAK-HSS',
      'MAK-LAS',
      'MAK-ELS',
    ])
    expect(V01_NODES.filter((n) => n.level !== 'L1')).toHaveLength(23)
    expect(byCode.get('MAK-TCE')).toMatchObject({ level: 'L3', parent: 'MAK-EEE' })
  })

  it('uses unique, well-formed codes and unique Arabic names', () => {
    expect(V01_CODES.size).toBe(V01_NODES.length)
    for (const code of V01_CODES) expect(code).toMatch(NODE_CODE)
    const names = V01_NODES.flatMap((n) => [n.nameAr, ...(n.synonymsAr ?? [])]).map(arabicKey)
    expect(new Set(names).size).toBe(names.length)
  })

  it('places every node one level under a known parent, with a typed relation', () => {
    for (const node of V01_NODES) {
      const parent = node.parent ? byCode.get(node.parent) : undefined
      if (node.parent) expect(parent, node.code).toBeDefined()
      const issues = placementIssues(
        node.level,
        parent ? { id: 0, level: parent.level as Level } : null,
        node.parentRelationType,
      )
      expect(issues, node.code).toEqual([])
    }
  })

  it('activates a domain exactly when one of its fields is active', () => {
    for (const domain of V01_NODES.filter((n) => n.level === 'L1')) {
      const fields = V01_NODES.filter((n) => n.parent === domain.code)
      const anyActive = fields.some((f) => f.activation === 'active')
      expect(domain.activation, domain.code).toBe(anyActive ? 'active' : 'listed')
    }
  })

  it('lists the 14 links of Table 13, all valid and none duplicated', () => {
    expect(V01_LINKS).toHaveLength(14)
    // The hierarchy as materialized paths, so the link rules can see ancestors.
    const ids = new Map([...V01_CODES].map((code, i) => [code, i + 1]))
    const path = (code: string): string => {
      const node = byCode.get(code)!
      return `${node.parent ? path(node.parent) : '/'}${ids.get(code)}/`
    }
    const seen = new Set<string>()
    for (const link of V01_LINKS) {
      expect(LINK_TYPES).toContain(link.type)
      expect(V01_CODES.has(link.from) && V01_CODES.has(link.to), link.from).toBe(true)
      const end = (code: string) => ({ id: ids.get(code)!, path: path(code), status: null })
      expect(linkIssues(end(link.from), end(link.to)), `${link.from}→${link.to}`).toEqual([])

      const key = (a: string, b: string) => `${a}|${b}|${link.type}`
      expect(seen.has(key(link.from, link.to))).toBe(false)
      if (NO_REVERSE_LINKS.includes(link.type)) {
        expect(seen.has(key(link.to, link.from))).toBe(false)
      }
      seen.add(key(link.from, link.to))
    }
  })
})
