/**
 * What the uptime monitor asks (P5-07): a server function started and answered. Pages come from
 * the CDN and would look well with every function down.
 *
 * It leaves the database alone on purpose: Neon's free plan has about 100 compute hours a month, and a
 * check every few minutes would keep it awake and spend them. A database that doesn't answer
 * is reported by the job runner, which asks it every 15 minutes.
 */
export const dynamic = 'force-dynamic'

export const GET = () =>
  Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } })
