import type { DefaultServerCellComponentProps } from 'payload'

import { StageGate } from '@/components/admin/StageGate'
import { POST_PUBLICATION, type Stage, STAGES } from '@/editorial/review'
import { onSiteIds } from '@/lib/publicArticles'

/** The stage in the articles list: its gate and name, and whether readers still see the article. */
export async function StageCell({ cellData, rowData, payload }: DefaultServerCellComponentProps) {
  const stage = STAGES.find((s) => s === cellData) ?? ('draft' satisfies Stage)
  const drafted = POST_PUBLICATION.includes(stage) && rowData?._status === 'draft'
  const offSite = drafted && !(await onSiteIds(payload, [rowData.id])).has(rowData.id)
  return <StageGate stage={stage} edited={drafted && !offSite} offSite={offSite} />
}
