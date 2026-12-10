import { createLocalReq, type Payload } from 'payload'

import { WITHDRAWALS_SLUG } from '@/collections/Withdrawals'
import { ARTICLE_CODE } from '@/lib/articleCode'
import { decodeSegment } from '@/lib/publicPaths'

export type WithdrawalNotice = {
  titleAr: string
  code: string
  reason: string
  withdrawnAt: string | null
}

/**
 * The notice a withdrawn article's addresses show instead of its text (P2-20; COPE): its
 * title and code, the reason and the date, and nothing else of it. Null for any other
 * article. The record is read as a visitor, so the names and internal note stay staff's.
 */
export async function loadWithdrawalNotice(
  payload: Payload,
  rawCode: string,
): Promise<WithdrawalNotice | null> {
  const code = decodeSegment(rawCode)?.toUpperCase()
  if (!code || !ARTICLE_CODE.test(code)) return null
  const { docs } = await payload.find({
    collection: 'articles',
    where: { code: { equals: code } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    select: { titleAr: true, code: true, stage: true },
  })
  const article = docs[0]
  if (!article || article.stage !== 'withdrawn') return null
  const req = await createLocalReq({}, payload)
  const found = await payload.find({
    collection: WITHDRAWALS_SLUG,
    where: { article: { equals: article.id } },
    limit: 1,
    depth: 0,
    overrideAccess: false,
    req,
  })
  const record = found.docs[0]
  if (!record) return null
  return {
    titleAr: article.titleAr,
    code: article.code ?? code,
    reason: record.reason,
    withdrawnAt: record.withdrawnAt ?? null,
  }
}
