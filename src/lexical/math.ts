/**
 * Math and chemistry (P2-06): formulas are stored as their source, TeX for math and mhchem
 * for chemistry, and rendered with KaTeX wherever they are shown (the editor now, the public
 * page in P3). Nothing rendered is stored, so a KaTeX upgrade re-renders every formula.
 *
 * Three nodes share this module: an inline formula (`math`), an inline chemical formula or
 * equation (`chem`, written as mhchem without the `\ce{…}` around it, e.g. `2H2 + O2 -> 2H2O`),
 * and a display equation on its own line (`equation`), which may be either.
 *
 * KaTeX runs with `trust: false`, so commands that could carry links, classes, styles or
 * images are refused; the server rejects any source that uses one, or that KaTeX can't parse.
 */
import katex from 'katex'
import 'katex/contrib/mhchem'

export const MATH_BLOCK = 'math'
export const CHEM_BLOCK = 'chem'
export const EQUATION_BLOCK = 'equation'

export type Notation = 'math' | 'chem'
export const NOTATIONS: Notation[] = ['math', 'chem']

/** Longest source, in characters: a formula in a sentence, and an equation on its own line. */
export const INLINE_MAX_CHARS = 500
export const DISPLAY_MAX_CHARS = 2000

/** Largest size, in ems, a formula may ask for (`\rule`, `\kern`, `\Huge` boxes, …). */
const MAX_SIZE_EM = 10

export type Rendered =
  | { ok: true; html: string }
  | { ok: false; reason: 'empty' | 'tooLong' | 'untrusted' | 'invalid'; detail?: string }

/** The TeX KaTeX reads for a source: chemistry is wrapped in mhchem's `\ce{…}`. */
export const toTeX = (source: string, notation: Notation): string =>
  notation === 'chem' ? `\\ce{${source}}` : source

/**
 * Render a formula to HTML (with MathML for screen readers). Never throws: an empty, overlong,
 * unparseable or untrusted source returns why instead, for validation and for the editor.
 */
export function renderFormula(
  value: unknown,
  { notation = 'math', display = false }: { notation?: Notation; display?: boolean } = {},
): Rendered {
  const source = typeof value === 'string' ? value.trim() : ''
  if (!source) return { ok: false, reason: 'empty' }
  if (source.length > (display ? DISPLAY_MAX_CHARS : INLINE_MAX_CHARS)) {
    return { ok: false, reason: 'tooLong' }
  }
  let untrusted = false
  try {
    const html = katex.renderToString(toTeX(source, notation), {
      displayMode: display,
      output: 'htmlAndMathml',
      throwOnError: true,
      trust: () => {
        untrusted = true
        return false
      },
      // Arabic words in \text{…} are welcome; don't warn about them.
      strict: 'ignore',
      maxSize: MAX_SIZE_EM,
      maxExpand: 1000,
      // A fresh object each time, so a \gdef in one formula never leaks into the next.
      macros: {},
    })
    return untrusted ? { ok: false, reason: 'untrusted' } : { ok: true, html }
  } catch (error) {
    const detail = error instanceof katex.ParseError ? error.rawMessage : undefined
    return { ok: false, reason: 'invalid', detail }
  }
}

export const isNotation = (value: unknown): value is Notation =>
  NOTATIONS.includes(value as Notation)
