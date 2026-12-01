/**
 * Development seed. Run with: pnpm seed
 *
 * Idempotent: safe to run repeatedly. Refuses to run in production.
 * Later phases extend this with the classification tree (P1-08) and sample content.
 */
import config from '@payload-config'
import { getPayload } from 'payload'

async function seed(): Promise<void> {
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production') {
    throw new Error('Refusing to seed in production.')
  }

  const email = process.env.SEED_ADMIN_EMAIL
  const password = process.env.SEED_ADMIN_PASSWORD
  if (!email || !password) {
    throw new Error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in .env')
  }

  const payload = await getPayload({ config })

  const existing = await payload.find({
    collection: 'users',
    where: { email: { equals: email } },
    limit: 1,
    overrideAccess: true,
  })

  if (existing.totalDocs === 0) {
    await payload.create({
      collection: 'users',
      data: { email, password },
      overrideAccess: true,
    })
    payload.logger.info(`Seed: created admin user ${email}`)
  } else {
    payload.logger.info(`Seed: admin user ${email} already exists`)
  }

  payload.logger.info('Seed complete.')
}

try {
  await seed()
  process.exit(0)
} catch (err) {
  console.error(err)
  process.exit(1)
}
