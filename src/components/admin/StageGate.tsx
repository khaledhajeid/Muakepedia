import { archPath } from '@/brand/gates'
import type { Stage } from '@/editorial/review'
import { ar } from '@/i18n/ar'

/**
 * How far the gate stands open at each editorial stage: closed while the article is a draft,
 * one leaf open while others work on it, open once readers can come in, barred when withdrawn.
 */
const DOORS: Record<Stage, 'closed' | 'half' | 'open' | 'barred'> = {
  draft: 'closed',
  editing: 'half',
  peerReview: 'half',
  approved: 'half',
  published: 'open',
  underRevision: 'half',
  withdrawn: 'barred',
}

const t = ar.articles

/** An article's stage as a gate, without its name: for use beside the name. */
export function Gate({ stage }: { stage: Stage }) {
  const door = DOORS[stage]
  return (
    <svg className="mk-gate" data-door={door} viewBox="-6 -6 112 132" aria-hidden="true">
      <path className="mk-gate__frame" d={archPath(120)} />
      {/* The leaves: both shut, or one; an open gate shows the way through instead. */}
      {door === 'closed' || door === 'barred' ? (
        <path
          className="mk-gate__leaf"
          d="M18 120V54C18 42 24 36 32 31L46 22V120ZM82 120V54C82 42 76 36 68 31L54 22V120Z"
        />
      ) : null}
      {door === 'half' ? (
        <path className="mk-gate__leaf" d="M82 120V54C82 42 76 36 68 31L54 22V120Z" />
      ) : null}
      {door === 'open' ? <path className="mk-gate__way" d="M30 120C42 96 62 96 58 66" /> : null}
      {door === 'barred' ? <path className="mk-gate__bar" d="M4 78H96" /> : null}
    </svg>
  )
}

/**
 * The gate and the stage's name; `edited`: a published article with changes not yet published;
 * `offSite`: one unpublished since, its gate shut whatever its stage says.
 */
export function StageGate({
  stage,
  edited,
  offSite,
}: {
  stage: Stage
  edited?: boolean
  offSite?: boolean
}) {
  if (offSite) {
    return (
      <span className="mk-stage" data-stage="draft">
        <Gate stage="draft" />
        <span>{t.stageOffSite}</span>
      </span>
    )
  }
  return (
    <span className="mk-stage" data-stage={stage}>
      <Gate stage={stage} />
      <span>{edited ? t.stageEdited(t.stages[stage]) : t.stages[stage]}</span>
    </span>
  )
}
