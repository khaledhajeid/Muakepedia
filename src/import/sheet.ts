import { ImportFileError, isOldOffice } from './word'

/*
 * Reads a table of rows from an Excel file (.xlsx) or CSV (P6-01), in the browser. Every cell
 * comes out as text: dates as YYYY-MM-DD, numbers as typed. The first row with anything in it
 * is the headings.
 */

export const SHEET_MAX_BYTES = 10 * 1024 * 1024

export type Sheet = { headers: string[]; rows: { line: number; cells: string[] }[] }

const two = (n: number) => String(n).padStart(2, '0')

export function cellText(value: unknown): string {
  if (value == null) return ''
  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? ''
      : `${value.getUTCFullYear()}-${two(value.getUTCMonth() + 1)}-${two(value.getUTCDate())}`
  }
  return String(value).replace(/\r\n?/g, '\n').trim()
}

/** The text of a CSV file: UTF-8 or UTF-16 where marked, else UTF-8, else Arabic Windows. */
export function decodeCsv(data: ArrayBuffer): string {
  const [a, b] = new Uint8Array(data.slice(0, 2))
  if (a === 0xff && b === 0xfe) return new TextDecoder('utf-16le').decode(data)
  if (a === 0xfe && b === 0xff) return new TextDecoder('utf-16be').decode(data)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data)
  } catch {
    // Excel's plain «CSV» on an Arabic Windows.
    return new TextDecoder('windows-1256').decode(data)
  }
}

/** The separator that splits the first line most: comma, semicolon (Arabic Excel) or tab. */
function separator(text: string): string {
  let quoted = false
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 }
  for (const c of text) {
    if (c === '"') quoted = !quoted
    else if (!quoted && c === '\n') break
    else if (!quoted && c in counts) counts[c]!++
  }
  return Object.entries(counts).reduce((x, y) => (y[1] > x[1] ? y : x))[0]
}

export function parseCsv(source: string): string[][] {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const sep = separator(text)
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (quoted) {
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = false
    } else if (c === '"' && cell === '') quoted = true
    else if (c === sep) {
      row.push(cell)
      cell = ''
    } else if (c === '\n') {
      rows.push([...row, cell])
      row = []
      cell = ''
    } else cell += c
  }
  if (cell || row.length) rows.push([...row, cell])
  return rows
}

/** Raw rows as a sheet: headings, then the rows that hold something, with their line in the file. */
export function toSheet(raw: unknown[][]): Sheet {
  const lines = raw.map((cells, i) => ({ line: i + 1, cells: cells.map(cellText) }))
  const filled = lines.filter(({ cells }) => cells.some(Boolean))
  const [head, ...rows] = filled
  return { headers: head?.cells ?? [], rows }
}

export async function readSheetFile(data: ArrayBuffer, fileName: string): Promise<Sheet> {
  if (data.byteLength > SHEET_MAX_BYTES) throw new ImportFileError('tooLarge')
  if (isOldOffice(data)) throw new ImportFileError('oldFormat')
  let raw: unknown[][]
  if (/\.xlsx$/i.test(fileName)) {
    try {
      const { default: readXlsx } = await import('read-excel-file/universal-single-thread')
      raw = (await readXlsx(data))[0]?.data ?? []
    } catch {
      throw new ImportFileError('unreadable')
    }
  } else raw = parseCsv(decodeCsv(data))
  const sheet = toSheet(raw)
  if (!sheet.rows.length) throw new ImportFileError('empty')
  return sheet
}
