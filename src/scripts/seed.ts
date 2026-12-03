/**
 * Development seed. Run with: pnpm seed
 *
 * Idempotent: safe to run repeatedly. Refuses to run in production.
 * Also seeds classification tree v0.1 (P1-08); later phases add sample content.
 */
import config from '@payload-config'
import { getPayload } from 'payload'

import { seedTreeV01 } from '@/tree/seedV01'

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
      data: { email, password, role: 'superAdmin' },
      overrideAccess: true,
    })
    payload.logger.info(`Seed: created admin user ${email}`)
  } else {
    // Databases synced by dev-mode push (not migrations) give old rows the default role.
    await payload.update({
      collection: 'users',
      id: existing.docs[0].id,
      data: { role: 'superAdmin', active: true },
      overrideAccess: true,
    })
    payload.logger.info(`Seed: admin user ${email} already exists (ensured Super Admin)`)
  }

  const tree = await seedTreeV01(payload)
  payload.logger.info(
    tree.seeded
      ? `Seed: tree v0.1 created (${tree.nodes} nodes, ${tree.links} links)`
      : 'Seed: tree v0.1 already present',
  )

  payload.logger.info('Seed complete.')
}

try {
  await seed()
  process.exit(0)
} catch (err) {
  console.error(err)
  process.exit(1)
}
