/**
 * Seeds classification tree v0.1 (P1-08). Run with: pnpm seed:tree
 *
 * Unlike the dev seed, this runs everywhere, production included: Vercel builds call it
 * after the migrations. It only writes to a database that has never held a v0.1 code,
 * so later runs leave the editors' tree alone.
 */
import config from '@payload-config'
import { getPayload } from 'payload'

import { seedTreeV01 } from '@/tree/seedV01'

try {
  const payload = await getPayload({ config })
  const result = await seedTreeV01(payload)
  payload.logger.info(
    result.seeded
      ? `Tree v0.1 seeded: ${result.nodes} nodes, ${result.links} links${result.release ? `, release ${result.release} opened` : ''}.`
      : 'Tree v0.1 already present; nothing to do.',
  )
  process.exit(0)
} catch (err) {
  console.error(err)
  process.exit(1)
}
