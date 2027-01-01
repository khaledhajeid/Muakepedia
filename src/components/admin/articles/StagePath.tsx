'use client'

import { useFormFields } from '@payloadcms/ui'

import { Gate } from '@/components/admin/StageGate'
import { PRE_PUBLICATION, type Stage, STAGES } from '@/editorial/review'
import { ar } from '@/i18n/ar'

const t = ar.articles

/** The way to publication, in order (Doc 2 table 8). */
const PATH: Stage[] = [...PRE_PUBLICATION, 'published']

/**
 * Above the article's form: the gates it passes through on its way to readers, those behind it
 * open. A published article under revision, or a withdrawn one, stands outside the path and
 * shows its own gate. Read-only: the stage is set in the sidebar.
 */
export function StagePath() {
  const value = useFormFields(([fields]) => fields.stage?.value)
  const stage = STAGES.find((s) => s === value) ?? 'draft'
  const at = PATH.indexOf(stage)
  const steps = at < 0 ? [stage] : PATH
  return (
    <ol className="mk-path" aria-label={t.stagePath}>
      {steps.map((step, i) => {
        const state = step === stage ? 'here' : i < at ? 'behind' : 'ahead'
        return (
          <li
            key={step}
            className="mk-path__step"
            data-state={state}
            aria-current={state === 'here' ? 'step' : undefined}
          >
            <Gate stage={state === 'behind' ? 'published' : state === 'ahead' ? 'draft' : step} />
            <span>{t.stages[step]}</span>
            {state === 'behind' ? <span className="mk-sr-only">{t.stagePassed}</span> : null}
          </li>
        )
      })}
    </ol>
  )
}
