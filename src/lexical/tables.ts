/**
 * Tables (P2-05): a numbered table in the body — "الجدول N", a title, the table itself and,
 * when the data comes from elsewhere, a source line (Doc 2 style rules: numbered tables with
 * sources). Like figures, the number is the table's position among the body's tables, so it
 * is never stored and always follows the text.
 *
 * The grid is a small rich-text editor of its own holding one Lexical table: cells take inline
 * formatting, links and citations, header rows/columns and merged cells, and tables pasted
 * from Word or Google Docs keep their structure.
 */

export const TABLE_BLOCK = 'table'

/** Longest title and source line, in characters of plain text. */
export const TABLE_TITLE_MAX_CHARS = 200
export const TABLE_SOURCE_MAX_CHARS = 400

/** Largest grid. Wider tables don't read on a phone; longer ones belong in a dataset. */
export const TABLE_MAX_ROWS = 60
export const TABLE_MAX_COLUMNS = 10

type LexicalJSON = {
  type?: string
  text?: string
  children?: LexicalJSON[]
  fields?: unknown
  colSpan?: number
}

export type TableFields = {
  id?: string
  blockType?: string
  title?: string | null
  table?: unknown
  source?: unknown
}

export type Table = { id: string; number: number; fields: TableFields }

const isTableBlock = (node: LexicalJSON): node is LexicalJSON & { fields: TableFields } =>
  node.type === 'block' &&
  (node.fields as { blockType?: string } | undefined)?.blockType === TABLE_BLOCK

/** The body's tables in reading order, numbered from 1. */
export function collectTables(state: unknown): Table[] {
  const out: Table[] = []
  const walk = (node: LexicalJSON | undefined) => {
    if (!node) return
    if (isTableBlock(node)) {
      out.push({ id: String(node.fields.id ?? ''), number: out.length + 1, fields: node.fields })
      return
    }
    node.children?.forEach(walk)
  }
  walk((state as { root?: LexicalJSON } | null)?.root)
  return out
}

const hasText = (node: LexicalJSON): boolean =>
  (typeof node.text === 'string' && node.text.trim() !== '') ||
  node.type === 'inlineBlock' ||
  (node.children ?? []).some(hasText)

export type GridShape = {
  /** Lexical table nodes in the value. */
  tables: number
  rows: number
  /** Widest row, counting merged cells by their span. */
  columns: number
  /** Whether any cell has content. */
  filled: boolean
  /** Whether there is content outside the table (a paragraph typed before or after it). */
  stray: boolean
}

/** The shape of a table block's grid value, for validation. */
export function gridShape(value: unknown): GridShape {
  const shape: GridShape = { tables: 0, rows: 0, columns: 0, filled: false, stray: false }
  const top = (value as { root?: LexicalJSON } | null)?.root?.children ?? []
  for (const node of top) {
    if (node.type !== 'table') {
      if (hasText(node)) shape.stray = true
      continue
    }
    shape.tables += 1
    for (const row of node.children ?? []) {
      if (row.type !== 'tablerow') continue
      shape.rows += 1
      let width = 0
      for (const cell of row.children ?? []) {
        if (cell.type !== 'tablecell') continue
        width += Math.max(1, cell.colSpan ?? 1)
        if (hasText(cell)) shape.filled = true
      }
      shape.columns = Math.max(shape.columns, width)
    }
  }
  return shape
}

/* An empty grid to start from: a header row and two body rows of three columns. ---------- */

const paragraph = () => ({
  type: 'paragraph',
  children: [],
  direction: null,
  format: '',
  indent: 0,
  textFormat: 0,
  textStyle: '',
  version: 1,
})

const cell = (header: boolean) => ({
  type: 'tablecell',
  children: [paragraph()],
  direction: null,
  format: '',
  indent: 0,
  version: 1,
  backgroundColor: null,
  colSpan: 1,
  // @lexical/table TableCellHeaderStates.ROW
  headerState: header ? 1 : 0,
  rowSpan: 1,
})

const row = (header: boolean, columns: number) => ({
  type: 'tablerow',
  children: Array.from({ length: columns }, () => cell(header)),
  direction: null,
  format: '',
  indent: 0,
  version: 1,
})

/** A new table's grid: one header row and `rows - 1` body rows. */
export function emptyGrid(rows = 3, columns = 3) {
  return {
    root: {
      type: 'root',
      children: [
        {
          type: 'table',
          children: Array.from({ length: rows }, (_, i) => row(i === 0, columns)),
          direction: null,
          format: '',
          indent: 0,
          version: 1,
        },
      ],
      direction: null,
      format: '',
      indent: 0,
      version: 1,
    },
  }
}
