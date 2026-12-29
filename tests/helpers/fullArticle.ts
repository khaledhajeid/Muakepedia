import type { Payload, RequiredDataFromCollectionSlug } from 'payload'
import sharp from 'sharp'

import { nextCode as nextDossierCode } from '@/lib/articleCode'

import { publishable } from './checklist'
import { cleanupTree, codeMaker } from './tree'

/*
 * An article with every part a page can carry (P5-03), for the accessibility checks: lead
 * figure, summary, infobox, contents, each block and inline block of the editor, notes,
 * references in both scripts, links to other entries, and a corrected version. `cleanup`
 * removes what it made.
 */

const TEXT =
  'تلتقط النباتات ضوء الشمس بأصباغ في أوراقها، وتحوّل طاقته إلى روابط كيميائية تبني بها السكر من الماء وثاني أكسيد الكربون. وكلما اشتدّ الضوء تسارعت التفاعلات حتى تبلغ حدًّا يفرضه توافر الماء وحرارة الهواء.'

let seq = 0
const t = (text: string, format = 0) => ({ type: 'text', text, format, version: 1 })
const p = (...children: object[]) => ({ type: 'paragraph', indent: 0, version: 1, children })
const h = (tag: 'h2' | 'h3', text: string) => ({
  type: 'heading',
  indent: 0,
  tag,
  version: 1,
  children: [t(text)],
})
const list = (listType: 'number' | 'bullet', items: string[]) => ({
  type: 'list',
  indent: 0,
  listType,
  tag: listType === 'number' ? 'ol' : 'ul',
  start: 1,
  version: 1,
  children: items.map((item, i) => ({
    type: 'listitem',
    indent: 0,
    value: i + 1,
    version: 1,
    children: [t(item)],
  })),
})
const link = (url: string, text: string) => ({
  type: 'link',
  indent: 0,
  version: 3,
  fields: { linkType: 'custom', url, newTab: false },
  children: [t(text)],
})
const root = (...children: object[]) => ({
  root: { type: 'root', version: 1, direction: 'rtl', format: '', indent: 0, children },
})
const block = (blockType: string, fields: Record<string, unknown>) => ({
  type: 'block',
  version: 2,
  fields: { id: `full${++seq}`, blockType, ...fields },
})
const inline = (blockType: string, fields: Record<string, unknown>) => ({
  type: 'inlineBlock',
  version: 1,
  fields: { id: `full${++seq}`, blockType, ...fields },
})
const grid = (rows: string[][]) =>
  root({
    type: 'table',
    indent: 0,
    version: 1,
    children: rows.map((cells, i) => ({
      type: 'tablerow',
      indent: 0,
      version: 1,
      children: cells.map((text, j) => ({
        type: 'tablecell',
        indent: 0,
        version: 1,
        headerState: i === 0 ? 1 : j === 0 ? 2 : 0,
        colSpan: 1,
        rowSpan: 1,
        children: [p(t(text))],
      })),
    })),
  })

async function picture(name: string) {
  const data = await sharp({
    create: { width: 1200, height: 800, channels: 3, background: '#4d6b3c' },
  })
    .jpeg()
    .toBuffer()
  return { data, mimetype: 'image/jpeg', name: `${name}.jpg`, size: data.length }
}

export async function createFullArticle(payload: Payload, tag: string) {
  const { next: nextCode, issued } = codeMaker()
  const as = <T>(data: unknown) => data as T
  const node = (data: object) =>
    payload.create({
      collection: 'classification-nodes',
      data: as<RequiredDataFromCollectionSlug<'classification-nodes'>>({
        code: nextCode(),
        status: 'approved',
        ...data,
      }),
      overrideAccess: true,
    })
  const media = async (name: string, alt: string) =>
    payload.create({
      collection: 'media',
      data: { alt, credit: 'موسوعة مُواكب', license: 'own', status: 'approved' },
      file: await picture(`${tag}-${name}`),
      overrideAccess: true,
    })

  const ready = await publishable(payload)
  const domain = await node({ nameAr: `مجال ${tag}`, nameEn: `Domain ${tag}`, level: 'L1' })
  const field = await node({
    nameAr: `حقل ${tag}`,
    nameEn: `Field ${tag}`,
    level: 'L2',
    parent: domain.id,
    parentRelationType: 'genusSpecies',
  })
  const [lead, inText, second] = [
    await media('lead', 'ورقة نبات تحت الضوء'),
    await media('figure', 'خلايا ورقة تحت المجهر'),
    await media('second', 'مقطع عرضي في ساق نبات'),
  ]
  const author = await payload.create({
    collection: 'authors',
    data: as<RequiredDataFromCollectionSlug<'authors'>>({
      nameAr: `كاتبة ${tag}`,
      nameEn: 'Huda Example',
      title: 'أستاذة مشاركة في علم الأحياء',
      affiliation: 'جامعة مثال',
      bio: 'تبحث في فسيولوجيا النبات وتدرّسها منذ عشرين عامًا.',
    }),
    overrideAccess: true,
  })
  const latin = await payload.create({
    collection: 'references',
    data: as<RequiredDataFromCollectionSlug<'references'>>({
      type: 'book',
      tier: '1',
      title: `Molecular mechanisms of photosynthesis ${tag}`,
      language: 'en',
      year: 2021,
      publisher: 'Example Press',
      contributors: [{ role: 'author', kind: 'person', family: 'Blankenship', given: 'Robert' }],
    }),
    overrideAccess: true,
  })
  const template = await payload.create({
    collection: 'infobox-templates',
    data: as<RequiredDataFromCollectionSlug<'infobox-templates'>>({
      name: `عملية حيوية ${tag}`,
      fields: [
        { key: 'place', label: 'موضعها', kind: 'text' },
        { key: 'mesh', label: 'معرّف MeSH', kind: 'authority', authority: 'mesh' },
      ],
    }),
    overrideAccess: true,
  })
  const { docs: admins } = await payload.find({
    collection: 'users',
    where: { role: { equals: 'superAdmin' } },
    limit: 1,
    overrideAccess: true,
  })
  const user = admins[0]
  const concept = await payload.create({
    collection: 'concepts',
    data: as<RequiredDataFromCollectionSlug<'concepts'>>({
      nameAr: `صبغة ${tag}`,
      definition: 'مادة ملوّنة تمتص جزءًا من طيف الضوء.',
      definitionSource: ready.references[0],
      field: field.id,
    }),
    user,
    overrideAccess: true,
  })
  for (const data of [
    { text: `صبغة ${tag}`, form: 'arabic', usage: 'preferred' },
    { text: 'Pigment', form: 'original', lang: 'en', usage: 'preferred' },
  ]) {
    await payload.create({
      collection: 'terms',
      data: as<RequiredDataFromCollectionSlug<'terms'>>({
        concept: concept.id,
        category: 'stable',
        status: 'verifying',
        sources: [ready.references[1]],
        ...data,
      }),
      user,
      overrideAccess: true,
    })
  }
  await payload.update({
    collection: 'concepts',
    id: concept.id,
    data: { status: 'active' },
    user,
    overrideAccess: true,
  })
  // Reaching production takes assessments and decisions (tests/int/dossiers.int.spec.ts).
  const dossier = await payload.db.create({
    collection: 'dossiers',
    data: {
      titleAr: `الطاقة في الأحياء ${tag}`,
      titleEn: 'Energy in living things',
      rationale: 'موضوع أساسي، والمحتوى العربي الرصين فيه نادر.',
      scope: 'مسارات الطاقة في الخلية.',
      exclusions: 'مصادر الطاقة الصناعية.',
      selectionSummary: 'اختير لأهميته العلمية.',
      selectedAt: '2026-12-01T09:00:00.000Z',
      status: 'inProduction',
      code: await nextDossierCode(payload, 'dossier'),
    },
  })

  const cite = (reference: number) => inline('citation', { reference })
  const body = root(
    p(
      t(TEXT),
      t(' '),
      cite(ready.references[0]!),
      t(' وتشترك فيها '),
      inline('glossaryTerm', { text: 'الأصباغ', concept: concept.id }),
      t(' كلها '),
      cite(latin.id),
      t('. ولها '),
      link('https://example.org/photosynthesis', 'موقع تعليمي'),
      t(' يشرحها.'),
      inline('footnote', { note: root(p(t('ملاحظة أولى فيها مصدر '), cite(latin.id), t('.'))) }),
    ),
    h('h2', 'الأصباغ والضوء'),
    p(t(TEXT), inline('footnote', { note: root(p(t('ملاحظة ثانية.'))) })),
    p(
      t('الطاقة '),
      inline('math', { tex: 'E = h\\nu' }),
      t(' والماء '),
      inline('chem', { formula: 'H2O' }),
      t(' ومعرّف '),
      inline('authority', { authority: 'mesh', identifier: 'D010788' }),
      t('.'),
    ),
    block('equation', {
      notation: 'chem',
      tex: '6CO2 + 6H2O + light -> C6H12O6 + 6O2 + 6H2O + 6CO2 + C6H12O6 + 6O2 + 6H2O + 6CO2',
    }),
    h('h3', 'أنواع الأصباغ'),
    list('bullet', ['اليخضور', 'الكاروتينات']),
    list('number', ['امتصاص الضوء', 'نقل الإلكترونات']),
    block('table', {
      title: 'الأصباغ وأطوال الموجات التي تمتصها',
      grid: grid([
        ['الصبغة', 'اللون', 'أول ذروة', 'ثاني ذروة', 'موضعها في الخلية', 'وظيفتها الأساسية'],
        ['اليخضور أ', 'أخضر مزرق', '٤٣٠ نانومترًا', '٦٦٢ نانومترًا', 'مركز التفاعل', 'التحويل'],
        ['اليخضور ب', 'أخضر مصفر', '٤٥٣ نانومترًا', '٦٤٢ نانومترًا', 'الهوائيات', 'الالتقاط'],
      ]),
      source: root(p(t('جمعها المحرر.'))),
    }),
    h('h2', 'نقل الإلكترونات'),
    p(t(TEXT)),
    {
      type: 'paragraph',
      indent: 0,
      version: 1,
      direction: 'ltr',
      children: [t('Photosynthesis converts light energy into chemical energy.')],
    },
    { type: 'quote', indent: 0, version: 1, children: [t('الضوء أول الغذاء.')] },
    block('figure', { media: inText.id, size: 'column' }),
    block('gallery', { images: [inText.id, second.id], caption: root(p(t('مقاطع من النبات.'))) }),
    ...(['note', 'definition', 'example', 'warning'] as const).map((kind) =>
      block('callout', { kind, title: 'تنبيه القارئ', body: root(p(t(TEXT))) }),
    ),
    block('video', {
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      title: 'شرح مصوّر للبناء الضوئي',
      credit: 'قناة مثال',
    }),
    h('h2', 'حدود السرعة'),
    p(t(TEXT)),
    p(t(TEXT)),
  )

  const article = await payload.create({
    collection: 'articles',
    data: as<RequiredDataFromCollectionSlug<'articles'>>({
      titleAr: `البناء الضوئي ${tag}`,
      titleEn: 'Photosynthesis in plants',
      primaryNode: field.id,
      ...ready,
      authors: [author.id, ...ready.authors],
      references: [...ready.references, latin.id],
      primaryDossier: dossier.id,
      summary: TEXT,
      leadMedia: lead.id,
      infoboxTemplate: template.id,
      infobox: [
        { key: 'place', value: 'البلاستيدات الخضراء' },
        { key: 'mesh', value: 'D010788' },
      ],
      body,
      _status: 'published',
    }),
    overrideAccess: true,
  })
  // A second version, so the page carries a correction notice and a history.
  await payload.update({
    collection: 'articles',
    id: article.id,
    data: as({
      summary: `${TEXT} ويختلف ذلك باختلاف النبات.`,
      correction: { kind: 'substantial', reason: 'تبيّن أن أحد أطوال الموجات المذكورة خطأ.' },
      checklist: { signed: true },
      _status: 'published',
    }),
    overrideAccess: true,
  })

  return {
    paths: {
      article: `/مقالة/${article.slug}`,
      version: `/a/${article.code}/v/1.0`,
      author: `/المؤلفون/${author.slug}`,
      concept: `/t/${concept.code}`,
      dossier: `/d/${dossier.code}`,
      node: `/التصنيف/${field.code}`,
    },
    async cleanup() {
      await payload.delete({ collection: 'articles', id: article.id, overrideAccess: true })
      const drop = (
        collection: Parameters<typeof payload.db.deleteMany>[0]['collection'],
        where: object,
      ) => payload.db.deleteMany({ collection, where: where as never })
      await drop('concept-history', { concept: { equals: concept.id } })
      await drop('terms', { concept: { equals: concept.id } })
      await drop('concepts', { id: { equals: concept.id } })
      await drop('dossiers', { id: { equals: dossier.id } })
      await payload.delete({ collection: 'authors', id: author.id, overrideAccess: true })
      await payload.delete({ collection: 'references', id: latin.id, overrideAccess: true })
      await payload.delete({
        collection: 'infobox-templates',
        id: template.id,
        overrideAccess: true,
      })
      for (const m of [lead, inText, second]) {
        await payload.delete({ collection: 'media', id: m.id, overrideAccess: true })
      }
      await cleanupTree(payload, { tag, codes: issued })
    },
  }
}
