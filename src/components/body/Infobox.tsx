import { ar } from '@/i18n/site'
import { renderFormula } from '@/lexical/math'
import { formatYear, type InfoboxEntry } from '@/lib/infobox'
import { publicPaths } from '@/lib/publicPaths'

const t = ar.article

function Value({ entry, nodes }: { entry: InfoboxEntry; nodes: Map<string, string> }) {
  switch (entry.kind) {
    case 'text':
      return entry.text
    case 'list':
      return (
        <ul role="list">
          {entry.items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      )
    case 'year':
      return formatYear(entry.year)
    case 'authority':
      return (
        <a href={entry.link.url} rel="noopener noreferrer external" dir="ltr" lang="en">
          {entry.link.name}: {entry.link.id}
        </a>
      )
    case 'node': {
      const name = nodes.get(entry.code)
      return <a href={publicPaths.node(entry.code)}>{name ?? entry.code}</a>
    }
    case 'formula': {
      const result = renderFormula(entry.source, { notation: 'chem' })
      if (!result.ok) return <code dir="ltr">{entry.source}</code>
      return (
        <span
          className="mk-formula"
          dir="ltr"
          // KaTeX output with trust: false (src/lexical/math.ts).
          dangerouslySetInnerHTML={{ __html: result.html }}
        />
      )
    }
  }
}

/**
 * The infobox card (P2-08; placed by `ArticleMain`, P3-07): the entries `resolveInfobox` keeps,
 * in the template's order, under the template's name. Tree nodes link to their page, named when
 * `nodes` has their title (code → Arabic title).
 */
export function Infobox({
  title,
  entries,
  nodes = new Map(),
}: {
  title: string
  entries: InfoboxEntry[]
  nodes?: Map<string, string>
}) {
  if (!entries.length) return null
  return (
    <aside className="mk-infobox" id="infobox" aria-label={t.infobox}>
      <div className="mk-infobox__head">
        <p className="mk-infobox__title">{title}</p>
      </div>
      <dl>
        {entries.map((entry) => (
          <div key={entry.key}>
            <dt>{entry.label}</dt>
            <dd>
              <Value entry={entry} nodes={nodes} />
            </dd>
          </div>
        ))}
      </dl>
    </aside>
  )
}
