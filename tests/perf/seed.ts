/**
 * The page the performance budgets measure (P5-02): one published article in Arabic at the
 * length and with the parts readers get — a lead figure, sections, an equation, a citation, a
 * figure further down — under an approved domain and field. Without it the database CI starts
 * from has no article, and Lighthouse would only see empty pages.
 *
 * Run with `pnpm perf:seed`, on a throwaway database (CI's, or a local one of its own): it
 * writes a published article. Refuses in production. Running it again does nothing.
 */
import config from '@payload-config'
import { getPayload, type RequiredDataFromCollectionSlug } from 'payload'
import sharp from 'sharp'

import { publishable } from '../helpers/checklist'
import PERF from './pages.json'

const TEXT =
  'تلتقط النباتات ضوء الشمس بأصباغ في أوراقها، وتحوّل طاقته إلى روابط كيميائية تبني بها السكر من الماء وثاني أكسيد الكربون. وتجري هذه العملية في عضيات خضراء صغيرة داخل الخلايا، تتراصّ فيها أغشية رقيقة تحمل الأصباغ والبروتينات التي تنقل الإلكترونات من جزيء إلى آخر. وكلما اشتدّ الضوء تسارعت التفاعلات حتى تبلغ حدًّا يفرضه توافر الماء وحرارة الهواء وتركيز الغاز فيه.'

let seq = 0
const t = (text: string) => ({ type: 'text', text, format: 0, version: 1 })
const p = (...children: object[]) => ({ type: 'paragraph', version: 1, children })
const h = (text: string) => ({ type: 'heading', tag: 'h2', version: 1, children: [t(text)] })
const block = (blockType: string, fields: Record<string, unknown>) => ({
  type: 'block',
  version: 2,
  fields: { id: `perf${++seq}`, blockType, ...fields },
})
const inline = (blockType: string, fields: Record<string, unknown>) => ({
  type: 'inlineBlock',
  version: 1,
  fields: { id: `perf${++seq}`, blockType, ...fields },
})

/** A picture with a photograph's detail (noise over a gradient), so its files weigh like one. */
async function photo(name: string) {
  const [width, height] = [2000, 1333]
  const noise = await sharp({
    create: {
      width: width / 4,
      height: Math.round(height / 4),
      channels: 3,
      background: '#4d6b3c',
      noise: { type: 'gaussian', mean: 110, sigma: 32 },
    },
  })
    .png()
    .toBuffer()
  const data = await sharp(noise)
    .resize(width, height, { kernel: 'cubic' })
    .jpeg({ quality: 88 })
    .toBuffer()
  return { data, mimetype: 'image/jpeg', name: `${name}.jpg`, size: data.length }
}

async function seedPerf(): Promise<void> {
  if (process.env.VERCEL_ENV) throw new Error('Refusing to seed on Vercel.')
  const payload = await getPayload({ config })
  const existing = await payload.count({
    collection: 'articles',
    where: { slug: { equals: PERF.slug } },
    overrideAccess: true,
  })
  if (existing.totalDocs) return payload.logger.info('Performance article already present.')

  const media = async (name: string, alt: string) =>
    payload.create({
      collection: 'media',
      data: { alt, credit: 'موسوعة مُواكب', license: 'own', status: 'approved' },
      file: await photo(name),
      overrideAccess: true,
    })
  const node = (data: object) =>
    payload.create({
      collection: 'classification-nodes',
      data: {
        status: 'approved',
        ...data,
      } as RequiredDataFromCollectionSlug<'classification-nodes'>,
      overrideAccess: true,
    })

  const ready = await publishable(payload)
  const [lead, inText] = [
    await media('perf-lead', 'ورقة نبات تحت الضوء'),
    await media('perf-figure', 'خلايا ورقة تحت المجهر'),
  ]
  const domain = await node({
    code: PERF.domain,
    nameAr: 'مجال القياس',
    nameEn: 'Performance domain',
    level: 'L1',
  })
  const field = await node({
    code: PERF.field,
    nameAr: 'حقل القياس',
    nameEn: 'Performance field',
    level: 'L2',
    parent: domain.id,
    parentRelationType: 'genusSpecies',
  })
  const section = (title: string) => [h(title), p(t(TEXT)), p(t(TEXT)), p(t(TEXT))]

  await payload.create({
    collection: 'articles',
    data: {
      titleAr: 'البناء الضوئي في النبات',
      titleEn: 'Photosynthesis in plants',
      slug: PERF.slug,
      primaryNode: field.id,
      ...ready,
      summary: TEXT,
      leadMedia: lead.id,
      body: {
        root: {
          type: 'root',
          version: 1,
          direction: 'rtl',
          format: '',
          indent: 0,
          children: [
            p(t(TEXT), inline('citation', { reference: ready.references[0] })),
            ...section('الأصباغ والضوء'),
            block('equation', {
              notation: 'chem',
              tex: '6CO2 + 6H2O -> C6H12O6 + 6O2',
            }),
            ...section('نقل الإلكترونات'),
            block('figure', { media: inText.id, size: 'column' }),
            ...section('بناء السكر'),
            ...section('حدود السرعة'),
          ],
        },
      },
      _status: 'published',
    } as unknown as RequiredDataFromCollectionSlug<'articles'>,
    overrideAccess: true,
  })
  payload.logger.info('Performance article seeded.')
}

try {
  await seedPerf()
  process.exit(0)
} catch (err) {
  console.error(err)
  process.exit(1)
}
