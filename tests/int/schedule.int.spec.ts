import { createLocalReq, getPayload, type Payload, type PayloadRequest } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { closeStuckRuns, STUCK_AFTER_MS } from '@/lib/schedule'
import config from '@/payload.config'

/*
 * A nightly run whose server was stopped half way must not keep its task from running again
 * (P5-08). Through Payload's own scheduler, as `/api/payload-jobs/run` calls it.
 */

const TASK = 'checkLinks' as const

let payload: Payload
let req: PayloadRequest

const jobs = async () =>
  (
    await payload.find({
      collection: 'payload-jobs',
      where: { taskSlug: { equals: TASK } },
      sort: 'id',
      pagination: false,
      overrideAccess: true,
    })
  ).docs
const clear = () =>
  payload.db.deleteMany({ collection: 'payload-jobs', where: { taskSlug: { equals: TASK } } })

/** A run claimed `ago` milliseconds before now. */
const claimed = async (ago: number) => {
  const job = await payload.jobs.queue({
    task: TASK,
    input: {},
    meta: { scheduled: true },
  } as never)
  await payload.db.updateJobs({
    id: job.id,
    data: { processing: true, updatedAt: new Date(Date.now() - ago).toISOString() },
    req,
  })
  return job.id
}

describe('Scheduled tasks', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    req = await createLocalReq({}, payload)
    await clear()
  })
  afterAll(clear)

  it('leaves a run that is still going', async () => {
    const id = await claimed(5 * 60_000)
    expect(await closeStuckRuns(req, TASK)).toBe(0)
    await payload.jobs.handleSchedules({ req })
    expect(await jobs()).toMatchObject([{ id, processing: true }])
    await clear()
  })

  it('closes one that was stopped, reports it and queues the next', async () => {
    const error = vi.spyOn(payload.logger, 'error').mockImplementation(() => {})
    const id = await claimed(STUCK_AFTER_MS + 60_000)
    await payload.jobs.handleSchedules({ req })
    const [stopped, next, ...rest] = await jobs()
    expect(stopped).toMatchObject({ id, processing: false, hasError: true })
    expect(next).toMatchObject({ processing: false, hasError: false })
    expect(rest).toEqual([])
    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ msg: expect.stringContaining(TASK) }),
    )
    error.mockRestore()
  })
})
