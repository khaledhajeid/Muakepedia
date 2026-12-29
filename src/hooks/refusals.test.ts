import { APIError, ValidationError, type PayloadRequest } from 'payload'
import { describe, expect, it } from 'vitest'

import { explainRefusal } from './refusals'

const req = {
  t: (_: string, { count }: { count: number }) =>
    count === 1 ? 'الحقل التالي غير صالح:' : 'الحقول التالية غير صالحة:',
} as unknown as PayloadRequest

/** The announcement for a refusal of these fields, as the REST API would answer it. */
const said = async (error: Error, data?: unknown) => {
  const result = { errors: [{ name: error.name, message: error.message, data }] }
  const out = await explainRefusal({ context: {}, error, req, result } as never)
  return (out?.response as unknown as typeof result) ?? result
}
const refused = (errors: { path: string; message: string }[]) => {
  const error = new ValidationError({ collection: 'articles', errors })
  return said(error, error.data)
}

describe('explainRefusal', () => {
  it('gives the reason a publish was refused, which no field shows', async () => {
    const own = { path: '_status', message: 'أنت من مؤلفي هذه المقالة.' }
    const { errors } = await refused([own])
    expect(errors[0].message).toBe('أنت من مؤلفي هذه المقالة.')
    // The field errors stay for the form and for other callers.
    expect(errors[0].data).toMatchObject({ errors: [own] })
  })

  it('names the refused fields in Arabic otherwise', async () => {
    expect((await refused([{ path: 'level', message: 'اختر المستوى.' }])).errors[0].message).toBe(
      'الحقل التالي غير صالح: level',
    )
    const two = await refused([
      { path: 'level', message: 'أ' },
      { path: 'slug', message: 'ب' },
    ])
    expect(two.errors[0].message).toBe('الحقول التالية غير صالحة: level, slug')
  })

  it('leaves other errors alone', async () => {
    expect((await said(new APIError('عطل', 400))).errors[0].message).toBe('عطل')
  })
})
