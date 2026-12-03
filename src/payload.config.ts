import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { ar } from '@payloadcms/translations/languages/ar'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import { payloadTotp } from 'payload-totp'
import sharp from 'sharp'

import { Authors } from './collections/Authors'
import { Users } from './collections/Users'
import { Media } from './collections/Media'
import { ClassificationNodes } from './collections/ClassificationNodes'
import { NodeChanges } from './collections/NodeChanges'
import { NodeRelations } from './collections/NodeRelations'
import { TreeReleases } from './collections/TreeReleases'
import { ar as strings } from './i18n/ar'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
    components: {
      graphics: {
        Icon: '/components/admin/Icon#Icon',
        Logo: '/components/admin/Logo#Logo',
      },
      providers: ['/components/admin/FontProvider#FontProvider'],
    },
    meta: {
      titleSuffix: strings.admin.titleSuffix,
      description: strings.admin.description,
      icons: [{ rel: 'icon', type: 'image/png', url: '/brand/mark-brand.png' }],
    },
  },
  // Arabic-only admin (RTL is automatic for 'ar'). Add languages here when the UI goes multilingual.
  i18n: {
    supportedLanguages: { ar },
    fallbackLanguage: 'ar',
  },
  collections: [
    Users,
    Authors,
    Media,
    ClassificationNodes,
    NodeRelations,
    NodeChanges,
    TreeReleases,
  ],
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: postgresAdapter({
    pool: {
      connectionString: process.env.DATABASE_URL || '',
    },
  }),
  sharp,
  plugins: [
    // Must stay last: it wraps the access of every collection added before it.
    payloadTotp({
      collection: 'users',
      forceSetup: true,
      totp: { issuer: 'Muakepedia' },
      forceWhiteBackgroundOnQrCode: true,
    }),
  ],
})
