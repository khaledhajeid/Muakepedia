import { describe, expect, it } from 'vitest'

import { citedReferenceIds } from './citations'
import { collectTables, emptyGrid, gridShape } from './tables'

const text = (value: string) => ({ type: 'text', text: value })
const p = (...children: object[]) => ({ type: 'paragraph', children })
const cite = (reference: number) => ({
  type: 'inlineBlock',
  fields: { id: `c${reference}`, blockType: 'citation', reference },
})
const cell = (content: object[] = [], colSpan = 1) => ({
  type: 'tablecell',
  colSpan,
  children: [p(...content)],
})
const row = (...cells: object[]) => ({ type: 'tablerow', children: cells })
const grid = (...nodes: object[]) => ({ root: { type: 'root', children: nodes } })
const table = (...rows: object[]) => ({ type: 'table', children: rows })
const block = (id: string, fields: object = {}) => ({
  type: 'block',
  fields: { id, blockType: 'table', ...fields },
})

describe('collectTables', () => {
  it('numbers the body’s tables in reading order and skips other blocks', () => {
    const body = grid(
      block('a'),
      { type: 'block', fields: { id: 'f', blockType: 'figure' } },
      p(text('بين الجدولين')),
      block('b'),
    )
    expect(collectTables(body).map((t) => [t.id, t.number])).toEqual([
      ['a', 1],
      ['b', 2],
    ])
    expect(collectTables(null)).toEqual([])
  })
})

describe('gridShape', () => {
  it('measures rows, the widest row counting merged cells, and content', () => {
    const value = grid(
      table(
        row(cell([text('العنصر')], 2), cell([text('النسبة')])),
        row(cell([text('O')]), cell([]), cell([text('46.6')])),
      ),
      p(),
    )
    expect(gridShape(value)).toEqual({
      tables: 1,
      rows: 2,
      columns: 3,
      filled: true,
      stray: false,
    })
  })

  it('notices text outside the table, a second table, and an empty grid', () => {
    expect(gridShape(grid(p(text('مقدمة')), table(row(cell([text('x')]))))).stray).toBe(true)
    expect(gridShape(grid(table(row(cell())), table(row(cell())))).tables).toBe(2)
    expect(gridShape(emptyGrid()).filled).toBe(false)
    expect(gridShape(undefined).tables).toBe(0)
  })

  it('starts new tables with a header row and two body rows of three columns', () => {
    const shape = gridShape(emptyGrid())
    expect([shape.tables, shape.rows, shape.columns]).toEqual([1, 3, 3])
    const rows = (emptyGrid().root.children[0] as { children: { children: object[] }[] }).children
    expect(rows.map((r) => (r.children[0] as { headerState: number }).headerState)).toEqual([
      1, 0, 0,
    ])
  })
})

describe('citations in tables', () => {
  it('are found in cells and in the source line', () => {
    const body = grid(
      block('t', {
        grid: grid(table(row(cell([text('46.6 '), cite(7)])))),
        source: grid(p(text('مقتبس من '), cite(8))),
      }),
    )
    expect(citedReferenceIds(body)).toEqual([7, 8])
  })
})
