'use client'

import type { DefaultCellComponentProps } from 'payload'

import { StageGate } from '@/components/admin/StageGate'
import { POST_PUBLICATION, type Stage, STAGES } from '@/editorial/review'

/** The stage in the articles list: its gate and name. */
export function StageCell({ cellData, rowData }: DefaultCellComponentProps) {
  const stage = STAGES.find((s) => s === cellData) ?? ('draft' satisfies Stage)
  const edited = POST_PUBLICATION.includes(stage) && rowData?._status === 'draft'
  return <StageGate stage={stage} edited={edited} />
}
