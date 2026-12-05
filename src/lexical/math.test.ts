import { describe, expect, it } from 'vitest'

import { formulaError } from './math/block'
import { DISPLAY_MAX_CHARS, INLINE_MAX_CHARS, renderFormula, toTeX } from './math'

describe('renderFormula', () => {
  it('renders LaTeX inline and on its own line, with MathML for screen readers', () => {
    const inline = renderFormula('E = mc^2')
    expect(inline.ok && inline.html).toContain('<math')
    const display = renderFormula('\\int_0^1 x\\,dx', { display: true })
    expect(display.ok && display.html).toContain('katex-display')
  })

  it('renders chemistry through mhchem without the \\ce{…} around it', () => {
    expect(toTeX('H2O', 'chem')).toBe('\\ce{H2O}')
    const water = renderFormula('2H2 + O2 -> 2H2O', { notation: 'chem' })
    expect(water.ok).toBe(true)
    expect(renderFormula('SO4^2-', { notation: 'chem' }).ok).toBe(true)
  })

  it('allows Arabic words in \\text{…}', () => {
    expect(renderFormula('v = \\frac{\\text{المسافة}}{\\text{الزمن}}').ok).toBe(true)
  })

  it('says why a source fails: empty, too long, unparseable', () => {
    expect(renderFormula('  ')).toEqual({ ok: false, reason: 'empty' })
    expect(renderFormula(null)).toEqual({ ok: false, reason: 'empty' })
    expect(renderFormula('x'.repeat(INLINE_MAX_CHARS + 1))).toMatchObject({ reason: 'tooLong' })
    expect(renderFormula('x'.repeat(INLINE_MAX_CHARS + 1), { display: true }).ok).toBe(true)
    expect(renderFormula('x'.repeat(DISPLAY_MAX_CHARS + 1), { display: true })).toMatchObject({
      reason: 'tooLong',
    })
    const broken = renderFormula('\\frac{1}{')
    expect(broken).toMatchObject({ ok: false, reason: 'invalid' })
    expect(!broken.ok && broken.detail).toBeTruthy()
    expect(renderFormula('\\notacommand x')).toMatchObject({ reason: 'invalid' })
  })

  it('refuses commands that carry links, classes, styles, ids, data or images', () => {
    for (const source of [
      '\\href{javascript:alert(1)}{x}',
      '\\url{https://example.com}',
      '\\includegraphics{https://example.com/a.png}',
      '\\htmlClass{x}{y}',
      '\\htmlId{x}{y}',
      '\\htmlStyle{color:red}{y}',
      '\\htmlData{a=b}{y}',
    ]) {
      expect(renderFormula(source)).toEqual({ ok: false, reason: 'untrusted' })
    }
    expect(renderFormula('\\ce{\\href{https://x.com}{H2O}}')).toMatchObject({ ok: false })
  })

  it('escapes what it renders and keeps macros from leaking between formulas', () => {
    const html = renderFormula('\\text{<script>alert(1)</script>}')
    expect(html.ok && html.html).not.toContain('<script>')
    expect(renderFormula('\\gdef\\foo{1}\\foo').ok).toBe(true)
    expect(renderFormula('\\foo')).toMatchObject({ reason: 'invalid' })
  })
})

describe('formulaError', () => {
  it('returns true or an Arabic message, with KaTeX’s detail for parse errors', () => {
    expect(formulaError('x^2', { notation: 'math', display: false })).toBe(true)
    expect(formulaError('', { notation: 'math', display: false })).toBe('اكتب الصيغة.')
    expect(formulaError('\\frac{1}{', { notation: 'math', display: false })).toMatch(
      /^تعذّرت قراءة الصيغة.*\(.+\)$/,
    )
    expect(formulaError('\\url{https://x.com}', { notation: 'chem', display: true })).toMatch(
      /غير مسموح/,
    )
  })
})
