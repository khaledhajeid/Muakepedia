import type { ReactNode } from 'react'

import { archPath, fieldColors, type FieldCode } from './gates'

/*
 * The drawings of the Gates identity (P6-08): one for each field of knowledge, in a 100×100
 * box, in a single colour and one style of line.
 */

const line = { fill: 'none', strokeLinejoin: 'round' } as const

const DRAWINGS: Record<FieldCode, (color: string) => ReactNode> = {
  // An atom.
  'MAK-NSC': (c) => (
    <>
      <g {...line} stroke={c} strokeWidth="4">
        <ellipse cx="50" cy="50" rx="40" ry="15" />
        <ellipse cx="50" cy="50" rx="40" ry="15" transform="rotate(60 50 50)" />
        <ellipse cx="50" cy="50" rx="40" ry="15" transform="rotate(120 50 50)" />
      </g>
      <circle cx="50" cy="50" r="8" fill={c} />
    </>
  ),
  // A suspension bridge.
  'MAK-ENG': (c) => (
    <path
      {...line}
      stroke={c}
      strokeWidth="5"
      d="M4 74H96M4 66C18 64 28 48 30 26 36 56 64 56 70 26 72 48 82 64 96 66M30 20V90M70 20V90M43 47V74M57 47V74M17 60V74M83 60V74"
    />
  ),
  // A chip.
  'MAK-CIS': (c) => (
    <>
      <g {...line} stroke={c} strokeWidth="4">
        <rect x="28" y="28" width="44" height="44" rx="5" />
        <path d="M38 28V10M50 28V10M62 28V10M38 72V90M50 72V90M62 72V90M28 38H10M28 50H10M28 62H10M72 38H90M72 50H90M72 62H90" />
      </g>
      <rect x="41" y="41" width="18" height="18" fill={c} />
    </>
  ),
  // A heart and its beat.
  'MAK-HMS': (c) => (
    <path
      {...line}
      stroke={c}
      strokeWidth="5"
      d="M50 88C20 66 10 50 10 35 10 12 40 10 50 30 60 10 90 12 90 35 90 50 80 66 50 88ZM12 50H34L42 34 54 64 62 50H88"
    />
  ),
  // A seedling.
  'MAK-ELS': (c) => (
    <>
      <path d="M50 94V38" stroke={c} strokeWidth="5" />
      <path
        fill={c}
        d="M50 64C22 64 14 46 14 30 36 30 50 42 50 64ZM50 46C50 22 64 10 86 10 86 32 74 46 50 46Z"
      />
    </>
  ),
  // An open book.
  'MAK-LAS': (c) => (
    <>
      <path
        {...line}
        stroke={c}
        strokeWidth="5"
        d="M50 26C38 16 22 16 8 20V80C22 76 38 76 50 86 62 76 78 76 92 80V20C78 16 62 16 50 26ZV86"
      />
      <path
        {...line}
        stroke={c}
        strokeWidth="4"
        d="M20 38C28 36 34 38 40 41M20 54C28 52 34 54 40 57M80 38C72 36 66 38 60 41M80 54C72 52 66 54 60 57"
      />
    </>
  ),
  // A colonnade.
  'MAK-HSS': (c) => (
    <path
      {...line}
      stroke={c}
      strokeWidth="5"
      d="M10 88H90M16 78H84M22 78V42M41 78V42M59 78V42M78 78V42M12 38H88L50 12Z"
    />
  ),
}

/** The logo's globe, for a field that has no drawing of its own yet. */
const globe = (c: string) => (
  <g {...line} stroke={c} strokeWidth="5">
    <circle cx="50" cy="50" r="38" />
    <ellipse cx="50" cy="50" rx="16" ry="38" />
    <path d="M12 50H88" />
  </g>
)

/**
 * A field's gate: the arch in the field's colour, its inner line and its drawing. The feet are
 * cut flat at `height` (in a 100-wide box), to stand on a road or an edge. `inverse` swaps the
 * two colours, for a gate on a ground of the field's own colour.
 */
export function FieldGate({
  code,
  height = 130,
  inverse = false,
  className,
}: {
  code: string | null
  height?: number
  inverse?: boolean
  className?: string
}) {
  const { gate, line: light } = fieldColors(code)
  const [fill, stroke] = inverse ? [light, gate] : [gate, light]
  const draw = (code && DRAWINGS[code as FieldCode]) || globe
  return (
    <svg viewBox={`0 0 100 ${height}`} className={className} aria-hidden="true">
      {/* Past the box, which cuts it: an edge on the box itself would show as a hairline. */}
      <path d={archPath(height + 10)} fill={fill} />
      <path
        d={archPath(height * 2)}
        transform="translate(10 12) scale(.8)"
        fill="none"
        stroke={stroke}
        strokeWidth="2.25"
      />
      <g transform={`translate(25 ${Math.round(height * 0.31 + 6)}) scale(.5)`}>{draw(stroke)}</g>
    </svg>
  )
}
