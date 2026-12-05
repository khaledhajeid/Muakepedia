import type { Block, Field } from 'payload'

import { ar } from '../../i18n/ar'
import {
  CHEM_BLOCK,
  EQUATION_BLOCK,
  isNotation,
  MATH_BLOCK,
  type Notation,
  NOTATIONS,
  renderFormula,
} from '../math'

const t = ar.editor
const errors = t.formula.errors

/** Payload validation for a formula's source: KaTeX must render it, with nothing untrusted. */
export const formulaError = (
  value: unknown,
  options: { notation: Notation; display: boolean },
): string | true => {
  const result = renderFormula(value, options)
  if (result.ok) return true
  if (result.reason === 'invalid' && result.detail) return `${errors.invalid} (${result.detail})`
  return errors[result.reason]
}

/** The live rendering under a source field (src/lexical/math/Preview.tsx). */
const preview = (clientProps: Record<string, unknown>): Field => ({
  name: 'preview',
  type: 'ui',
  admin: {
    components: { Field: { path: '/lexical/math/Preview#FormulaField', clientProps } },
  },
})

/** A formula in a sentence, in LaTeX: "the energy E = mc² of …". */
export const MathBlock: Block = {
  slug: MATH_BLOCK,
  interfaceName: 'MathBlock',
  labels: { singular: t.math.singular, plural: t.math.plural },
  admin: {
    disableBlockName: true,
    components: { Block: '/lexical/math/Chip#MathChip' },
  },
  fields: [
    {
      name: 'tex',
      label: t.math.tex,
      type: 'text',
      required: true,
      admin: { description: t.math.texHint, className: 'mk-formula-source' },
      validate: (value: unknown) => formulaError(value, { notation: 'math', display: false }),
    },
    preview({ source: 'tex', notation: 'math' }),
  ],
}

/** A chemical formula or equation in a sentence, in mhchem: "water (H₂O) …". */
export const ChemBlock: Block = {
  slug: CHEM_BLOCK,
  interfaceName: 'ChemBlock',
  labels: { singular: t.chem.singular, plural: t.chem.plural },
  admin: {
    disableBlockName: true,
    components: { Block: '/lexical/math/Chip#ChemChip' },
  },
  fields: [
    {
      name: 'formula',
      label: t.chem.formula,
      type: 'text',
      required: true,
      admin: { description: t.chem.formulaHint, className: 'mk-formula-source' },
      validate: (value: unknown) => formulaError(value, { notation: 'chem', display: false }),
    },
    preview({ source: 'formula', notation: 'chem' }),
  ],
}

/** An equation on its own line, math or chemistry. */
export const EquationBlock: Block = {
  slug: EQUATION_BLOCK,
  interfaceName: 'EquationBlock',
  labels: { singular: t.equation.singular, plural: t.equation.plural },
  admin: {
    disableBlockName: true,
    components: { Block: '/lexical/math/Equation#EquationPreview' },
  },
  fields: [
    {
      name: 'notation',
      label: t.equation.notation,
      type: 'radio',
      required: true,
      defaultValue: 'math',
      options: NOTATIONS.map((value) => ({ value, label: t.equation.notations[value] })),
      admin: { layout: 'horizontal' },
      validate: (value: unknown) => (isNotation(value) ? true : errors.notation),
    },
    {
      name: 'tex',
      label: t.equation.source,
      type: 'textarea',
      required: true,
      admin: { description: t.equation.sourceHint, className: 'mk-formula-source', rows: 3 },
      validate: (value: unknown, { siblingData }: { siblingData?: { notation?: unknown } }) =>
        formulaError(value, {
          notation: isNotation(siblingData?.notation) ? siblingData.notation : 'math',
          display: true,
        }),
    },
    preview({ source: 'tex', notationField: 'notation', display: true }),
  ],
}
