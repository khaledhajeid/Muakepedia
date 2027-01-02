/*
 * The Gates identity (P6-08): the logo's arch as a shape of its own, and the colours of the
 * seven fields of knowledge. Used by the admin, and by the public site as it moves over.
 */

/** The arch in a 100-wide box, its feet at `height` (62 or more). */
export const archPath = (height: number) =>
  `M0 ${height}V52C0 34 10 24 22 17L50 0 78 17C90 24 100 34 100 52V${height}Z`

/** The seven top fields: the gate's colour, and the lighter colour drawn on it. */
export const FIELD_COLORS = {
  'MAK-NSC': { gate: '#2f3e8f', line: '#f2b63c' },
  'MAK-ENG': { gate: '#b8441a', line: '#ffe2c9' },
  'MAK-CIS': { gate: '#0f7480', line: '#ffd9a8' },
  'MAK-HMS': { gate: '#bb2744', line: '#ffe0e0' },
  'MAK-ELS': { gate: '#2f7d4a', line: '#f4e3a1' },
  'MAK-LAS': { gate: '#70307f', line: '#f6c6dd' },
  'MAK-HSS': { gate: '#956000', line: '#fff0c9' },
} as const

export type FieldCode = keyof typeof FIELD_COLORS

/** A field's colours; the brand's own for a field that has none yet. */
export const fieldColors = (code: string | null): { gate: string; line: string } =>
  FIELD_COLORS[code as FieldCode] ?? { gate: '#5c1d3a', line: '#f3dfe7' }
