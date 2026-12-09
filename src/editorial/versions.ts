/*
 * Article versions and corrections (P2-19; Doc 2 §9.1, Doc 1 §11). Each publication is a
 * numbered version, `major.minor`: the first is 1.0; a minor correction (wording, form)
 * raises the minor number; a substantial correction (one that changes a meaning or a
 * result) raises the major number and carries a public notice with its date and reason.
 * Every publication adds a line to the article's changelog, and each published version
 * stays readable and citable at its own address (`/a/MAA-…/v/2.0`).
 */

export const CORRECTION_KINDS = ['minor', 'substantial'] as const
export type CorrectionKind = (typeof CORRECTION_KINDS)[number]

/** A changelog line: the first publication, a correction, or an older text put back. */
export const CHANGE_KINDS = ['first', 'minor', 'substantial', 'restore'] as const
export type ChangeKind = (typeof CHANGE_KINDS)[number]

export const VERSION_PATTERN = /^(\d{1,4})\.(\d{1,4})$/

export const FIRST_VERSION = '1.0'

/** `major.minor` as numbers, or null when it is not one. */
export function parseVersion(value: unknown): [number, number] | null {
  const match = typeof value === 'string' ? VERSION_PATTERN.exec(value) : null
  return match ? [Number(match[1]), Number(match[2])] : null
}

/**
 * The version a publication gets after `current`. Articles published before versions
 * existed count as 1.0. Restoring an older text is a substantial change: readers are told.
 */
export function nextVersion(current: string | null | undefined, kind: ChangeKind): string {
  if (kind === 'first') return FIRST_VERSION
  const [major, minor] = parseVersion(current) ?? [1, 0]
  return kind === 'minor' ? `${major}.${minor + 1}` : `${major + 1}.0`
}

/** Whether a changelog line is a correction notice readers must see (§9.1). */
export const isNotice = (kind: string | null | undefined) =>
  kind === 'substantial' || kind === 'restore'

/**
 * A version as Arabic text shows it (DESIGN.md: Arabic-Indic digits in Arabic text, as in
 * «الإصدار ٠٫١»); addresses and citations keep `1.0`.
 */
export const displayVersion = (version: string) =>
  version.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]).replace('.', '٫')
