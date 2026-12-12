import type { Field, GlobalConfig, Tab } from 'payload'

import {
  ARTICLE_LEVELS,
  type ArticleLevel,
  DEFAULT_STANDARDS,
  levelKey,
  STANDARDS_SLUG,
  TIER_RULES,
} from '@/editorial/standards'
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
