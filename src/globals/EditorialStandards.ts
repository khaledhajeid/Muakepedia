import type { Field, GlobalBeforeChangeHook, GlobalConfig, Tab } from 'payload'
import { ValidationError } from 'payload'

import { CRITERIA, DEFAULT_SELECTION, SCORE_MAX, SCORE_MIN } from '@/dossiers/rules'

import {
  ARTICLE_LEVELS,
  type ArticleLevel,
  DEFAULT_STANDARDS,
  levelKey,
  STANDARDS_SLUG,
  TIER_RULES,
} from '@/editorial/standards'
import { DEFAULT_SAMPLE } from '@/editorial/sampleChecks'
import { ar } from '@/i18n/ar'

import { notSuperAdmin, publicRead, superAdminOnly } from './shared'

/*
 * The editorial standards per article level (P2-17; Doc 2 §5.3, §9.2, §11.1; Doc 1 §13.2):
 * proposals to calibrate after the pilot, so the Super Admin edits them here rather than in
 * code. Read by the article hooks, the admin and the dashboard through
 * `src/editorial/load.ts`, which falls back to the documents' values until the first save.
 * Readable by anyone: the policy pages may quote them (Doc 2 §10).
 */

const t = ar.standards

const levelFields = (level: ArticleLevel): Field[] => {
  const d = DEFAULT_STANDARDS.levels[level]
  return [
    {
      type: 'row',
      fields: [
        {
          name: 'minReferences',
          label: t.minReferences,
          type: 'number',
          required: true,
          min: 0,
          max: 200,
          defaultValue: d.minReferences,
        },
        {
          name: 'tierRule',
          label: t.tierRule,
          type: 'select',
          required: true,
          options: TIER_RULES.map((value) => ({ value, label: t.tierRules[value] })),
          defaultValue: d.tierRule,
          admin: { description: t.tierRuleHint },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'reviewMonths',
          label: t.reviewMonths,
          type: 'number',
          min: 1,
          max: 120,
          defaultValue: d.reviewMonths ?? undefined,
          admin: { description: t.reviewMonthsHint },
        },
        {
          name: 'weight',
          label: t.weight,
          type: 'number',
          required: true,
          min: 0,
          max: 100,
          defaultValue: d.weight,
          admin: { description: t.weightHint },
        },
      ],
    },
    {
      name: 'annualSample',
      label: t.annualSample,
      type: 'checkbox',
      defaultValue: d.annualSample,
    },
    {
      name: 'sections',
      label: t.sections,
      labels: { singular: t.section, plural: t.sections },
      type: 'array',
      maxRows: 30,
      defaultValue: d.sections.map((title) => ({ title })),
      admin: { description: t.sectionsHint },
      fields: [{ name: 'title', label: t.sectionTitle, type: 'text', required: true }],
    },
  ]
}

const sel = ar.dossiers.settings

/** The criteria's weights add up to 100 (Doc 1 table 6). */
const weightsAddUp: GlobalBeforeChangeHook = ({ data, req }) => {
  const weights = (data as { selectionWeights?: Record<string, number | null> }).selectionWeights
  if (weights) {
    const total = CRITERIA.reduce((sum, c) => sum + (weights[c] ?? DEFAULT_SELECTION.weights[c]), 0)
    if (total !== 100) {
      throw new ValidationError({
        global: STANDARDS_SLUG,
        errors: [{ path: 'selectionWeights', message: sel.weightsTotal(total) }],
        req,
      })
    }
  }
  return data
}

const selectionTab: Tab = {
  label: sel.tab,
  description: sel.description,
  fields: [
    {
      name: 'selectionWeights',
      label: sel.weights,
      type: 'group',
      admin: { description: sel.weightsHint },
      fields: CRITERIA.map((c) => ({
        name: c,
        label: ar.dossiers.criteria[c],
        type: 'number' as const,
        required: true,
        min: 0,
        max: 100,
        defaultValue: DEFAULT_SELECTION.weights[c],
      })),
    },
    {
      type: 'row',
      fields: [
        {
          name: 'selectionThreshold',
          label: sel.threshold,
          type: 'number',
          required: true,
          min: 0,
          max: 100,
          defaultValue: DEFAULT_SELECTION.threshold,
        },
        {
          name: 'selectionMinCriterion',
          label: sel.minCriterion,
          type: 'number',
          required: true,
          min: SCORE_MIN,
          max: SCORE_MAX,
          defaultValue: DEFAULT_SELECTION.minCriterion,
        },
        {
          name: 'selectionMinAssessors',
          label: sel.minAssessors,
          type: 'number',
          required: true,
          min: 1,
          max: 20,
          defaultValue: DEFAULT_SELECTION.minAssessors,
        },
      ],
    },
  ],
}

const levelTabs: Tab[] = ARTICLE_LEVELS.map((level) => ({
  name: levelKey(level),
  label: ar.articleLevels[level],
  fields: levelFields(level),
}))

export const EditorialStandards: GlobalConfig = {
  slug: STANDARDS_SLUG,
  label: t.label,
  admin: { group: t.group, description: t.description, hidden: notSuperAdmin },
  access: { read: () => true, update: superAdminOnly },
  custom: publicRead,
  hooks: { beforeChange: [weightsAddUp] },
  fields: [
    {
      type: 'tabs',
      tabs: [
        ...levelTabs,
        {
          label: t.production,
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'targetItems',
                  label: t.targetItems,
                  type: 'number',
                  required: true,
                  min: 1,
                  defaultValue: DEFAULT_STANDARDS.target.items,
                },
                {
                  name: 'targetDate',
                  label: t.targetDate,
                  type: 'date',
                  required: true,
                  defaultValue: DEFAULT_STANDARDS.target.by,
                  admin: { date: { pickerAppearance: 'dayOnly' } },
                },
              ],
            },
          ],
        },
        {
          label: t.relations,
          fields: [
            {
              name: 'minRelations',
              label: t.minRelations,
              type: 'number',
              min: 1,
              max: 100,
              admin: { description: t.minRelationsHint },
            },
          ],
        },
        selectionTab,
        {
          label: t.audit,
          description: t.auditHint,
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'sampleArticles',
                  label: t.sampleArticles,
                  type: 'number',
                  required: true,
                  min: 1,
                  max: 100,
                  defaultValue: DEFAULT_SAMPLE.articles,
                },
                {
                  name: 'sampleTerms',
                  label: t.sampleTerms,
                  type: 'number',
                  required: true,
                  min: 1,
                  max: 100,
                  defaultValue: DEFAULT_SAMPLE.terms,
                },
              ],
            },
          ],
        },
        {
          label: t.records,
          fields: [
            {
              name: 'reportRetentionYears',
              label: t.reportRetentionYears,
              type: 'number',
              min: 1,
              max: 100,
              admin: { description: t.reportRetentionHint },
            },
          ],
        },
      ],
    },
  ],
}
