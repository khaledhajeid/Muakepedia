import type { PayloadRequest, TaskConfig } from 'payload'

/*
 * When the nightly and quarterly tasks run (P5-08). Payload queues a task's next run only while
 * no earlier one is waiting or running. A run whose server was stopped half way stays marked
 * «processing» for good, and would keep its task from ever running again without a word: one that
 * has been running for longer than a server may live is closed as failed, which is reported, and
 * the next run is queued as usual.
 */

const QUEUE = 'default'

/** Vercel stops a function after minutes; an hour leaves no doubt. */
export const STUCK_AFTER_MS = 60 * 60_000

export async function closeStuckRuns(req: PayloadRequest, taskSlug: string, now = new Date()) {
  const stuck = await req.payload.db.updateJobs({
    data: {
      processing: false,
      hasError: true,
      error: { message: 'Stopped before it finished' },
      updatedAt: now.toISOString(),
    },
    where: {
      and: [
        { taskSlug: { equals: taskSlug } },
        { processing: { equals: true } },
        { completedAt: { exists: false } },
        { updatedAt: { less_than: new Date(now.getTime() - STUCK_AFTER_MS).toISOString() } },
      ],
    },
    req,
  })
  for (const { id } of stuck ?? []) {
    req.payload.logger.error({ id, msg: `Scheduled task ${taskSlug} stopped before it finished` })
  }
  return stuck?.length ?? 0
}

/** A task's schedule, by cron (UTC). */
export const every = (cron: string): NonNullable<TaskConfig['schedule']> => [
  {
    cron,
    queue: QUEUE,
    hooks: {
      beforeSchedule: async (args) => {
        const task = args.queueable.taskConfig?.slug
        if (task) await closeStuckRuns(args.req, task)
        return args.defaultBeforeSchedule(args)
      },
    },
  },
]
