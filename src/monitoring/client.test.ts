// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const send = vi.fn()
const loaded = vi.fn()
vi.mock('./browser', () => {
  loaded()
  return { send }
})

const start = async (dsn: string) => {
  vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', dsn)
  return import('./client')
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

describe('errors in the browser (P5-07)', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
  })

  it('fetches the SDK on the first error, not before, and stops after five', async () => {
    const { listenForErrors, reportClientError } = await start('https://key@example.org/1')
    listenForErrors()
    await settle()
    expect(loaded).not.toHaveBeenCalled()
    const error = new Error('first')
    window.dispatchEvent(new ErrorEvent('error', { error }))
    await vi.waitFor(() => expect(send).toHaveBeenCalledExactlyOnceWith(error))
    for (let i = 0; i < 10; i++) reportClientError(new Error(`${i}`))
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(5))
    await settle()
    expect(send).toHaveBeenCalledTimes(5)
  })

  it('skips what the server reported, cancelled loads and errors with nothing in them', async () => {
    const { reportClientError } = await start('https://key@example.org/1')
    reportClientError(Object.assign(new Error('x'), { digest: '123' }))
    reportClientError(Object.assign(new Error('x'), { name: 'AbortError' }))
    reportClientError(undefined)
    await settle()
    expect(send).not.toHaveBeenCalled()
  })

  it('does nothing without a DSN', async () => {
    const { reportClientError } = await start('')
    reportClientError(new Error('x'))
    await settle()
    expect(loaded).not.toHaveBeenCalled()
  })
})
