import { ValidationError, type AfterErrorHook } from 'payload'

/*
 * What the admin says when the server refuses a save. Payload shows a field's own message
 * under the field and announces only «The following field is invalid: <path>», in English for
 * errors our hooks throw. A refusal to publish belongs to `_status`, which has no field on
 * screen, so its reason (own article, withdrawn, another editor's reviewer…) was never shown.
 *
 * Here the announcement gives that reason itself, and any other is put in the reader's
 * language. The list of field errors is left as it was, for the form and other callers.
 */
export const explainRefusal: AfterErrorHook = ({ error, req, result }) => {
  if (!(error instanceof ValidationError) || !result?.errors) return
  const errors = (error.data as { errors?: { path?: string; message?: string }[] })?.errors ?? []
  if (!errors.length) return
  const reasons = errors.flatMap((e) => (e.path === '_status' && e.message ? [e.message] : []))
  const message = reasons.length
    ? [...new Set(reasons)].join(' ')
    : [
        req.t('error:followingFieldsInvalid', { count: errors.length }),
        // Payload names the fields after the colon, by label where it has one.
        error.message.slice(error.message.indexOf(':') + 1).trim(),
      ].join(' ')
  return { response: { ...result, errors: [{ ...result.errors[0], message }] } as typeof result }
}
