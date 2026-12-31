import { randomInt } from 'node:crypto'

import type { ArticleLevel } from './standards'

/* Drawing the quarterly sample (its rules: ./sampleChecks.ts). On the server only. */

/** `2027-Q1`: the quarter a date falls in, in UTC. */
export const quarterOf = (date: Date): string =>
  `${date.getUTCFullYear()}-Q${Math.floor(date.getUTCMonth() / 3) + 1}`

type Pick = (below: number) => number

/** `size` items drawn at random, each as likely as any other (Fisher–Yates). */
export function draw<T>(items: readonly T[], size: number, pick: Pick = randomInt): T[] {
  const pool = [...items]
  const n = Math.min(Math.max(size, 0), pool.length)
  for (let i = 0; i < n; i++) {
    const j = i + pick(pool.length - i)
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, n)
}

/**
 * Articles drawn at random, with at least one of each level whose articles are reviewed by
 * yearly sample instead of on a date (Doc 2 table 10, level D): left to chance, a level with
 * few articles could go unseen all year.
 */
export function drawArticles<T extends { level?: string | null }>(
  articles: readonly T[],
  size: number,
  sampled: readonly ArticleLevel[],
  pick: Pick = randomInt,
): T[] {
  const first = sampled
    .flatMap((level) =>
      draw(
        articles.filter((a) => a.level === level),
        1,
        pick,
      ),
    )
    .slice(0, Math.max(size, 0))
  const rest = articles.filter((a) => !first.includes(a))
  return [...first, ...draw(rest, size - first.length, pick)]
}
