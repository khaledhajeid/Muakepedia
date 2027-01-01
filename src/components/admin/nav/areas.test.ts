import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { AREAS, areasOf, isAt } from './areas'

const item = (slug: string, label = slug) => ({ slug, label, href: `/admin/collections/${slug}` })

describe('the admin menu', () => {
  it('names each section once', () => {
    const named = Object.values(AREAS).flat()
    expect(new Set(named).size).toBe(named.length)
  })

  it('has a place for every collection the project defines', () => {
    const dir = path.resolve(import.meta.dirname, '../../../collections')
    const named = new Set(Object.values(AREAS).flat())
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.ts'))) {
      const text = readFileSync(path.join(dir, file), 'utf8')
      const slug = /^ {2}slug: '([\w-]+)'/m.exec(text)?.[1]
      if (slug) expect(named, file).toContain(slug)
    }
  })

  it('keeps the order of an area, and leaves out what the viewer may not see', () => {
    const areas = areasOf([item('withdrawals'), item('articles'), item('media')])
    expect(areas.map((a) => a.id)).toEqual(['articles', 'library'])
    expect(areas[0].items.map((i) => i.slug)).toEqual(['articles', 'withdrawals'])
  })

  it('never loses a section no area names', () => {
    const areas = areasOf([item('brand-new')])
    expect(areas).toMatchObject([{ id: 'accounts', items: [{ slug: 'brand-new' }] }])
  })

  it('does not repeat the name of the area on its first section', () => {
    const [area] = areasOf([item('articles', 'المقالات')])
    expect(area.label).toBe('المقالات')
    expect(area.items[0].label).toBe('كل المقالات')
  })

  it('tells a section from one whose address starts the same', () => {
    expect(isAt('/admin/collections/terms/4', '/admin/collections/terms')).toBe(true)
    expect(isAt('/admin/collections/terms-old', '/admin/collections/terms')).toBe(false)
  })
})
