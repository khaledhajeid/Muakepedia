import type { WidgetServerProps } from 'payload'

import { auditState } from '@/dashboard/data'
import { QUALITY_SAMPLES_SLUG } from '@/editorial/drawSample'
import { ar } from '@/i18n/ar'
import { LINK_CHECKS_SLUG } from '@/links/check'

import { adminRoute, Empty, More, Row, Widget } from './shared'

const t = ar.dashboard.audit

/** What the periodic checks found: broken external links, and the quarterly sample's progress. */
export async function AuditWidget({ req }: WidgetServerProps) {
  const state = await auditState(req)
  if (!state) return null
  const { links, items, sample } = state
  const collections = `${adminRoute(req)}/collections`
  const checked = links.broken + links.unverified + links.ok > 0
  return (
    <Widget
      id="audit"
      title={t.label}
      count={links.broken}
      footer={
        links.broken
          ? {
              href: `${collections}/${LINK_CHECKS_SLUG}?where[status][equals]=broken`,
              label: t.allLink,
            }
          : undefined
      }
    >
      {sample ? (
        <ul className="mk-widget__list">
          <Row
            href={`${collections}/${QUALITY_SAMPLES_SLUG}/${sample.id}`}
            title={`${t.sample} ${sample.period}`}
          >
            {t.progress(sample.done, sample.of)}
          </Row>
        </ul>
      ) : null}
      {checked ? (
        <>
          <dl className="mk-widget__tally">
            <div className={links.broken ? 'mk-widget__tally-item--alert' : undefined}>
              <dt>{t.broken}</dt>
              <dd>{links.broken}</dd>
            </div>
            <div>
              <dt>{t.unverified}</dt>
              <dd>{links.unverified}</dd>
            </div>
            <div>
              <dt>{t.ok}</dt>
              <dd>{links.ok}</dd>
            </div>
          </dl>
          {items.length ? (
            <ul className="mk-widget__list mk-widget__list--links">
              {items.map((link) => (
                <Row
                  key={link.id}
                  href={`${collections}/${LINK_CHECKS_SLUG}/${link.id}`}
                  title={<bdi dir="ltr">{link.url}</bdi>}
                >
                  {link.copyFound ? t.copyFound : null}
                </Row>
              ))}
            </ul>
          ) : (
            <Empty>{t.none}</Empty>
          )}
          <More shown={items.length} total={links.broken} />
        </>
      ) : (
        <Empty>{t.notYet}</Empty>
      )}
    </Widget>
  )
}
