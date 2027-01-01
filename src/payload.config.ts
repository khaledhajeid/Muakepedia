import { postgresAdapter } from '@payloadcms/db-postgres'
import { s3Storage } from '@payloadcms/storage-s3'
import { ar } from '@payloadcms/translations/languages/ar'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import { payloadTotp } from 'payload-totp'
import sharp from 'sharp'

import { Articles } from './collections/Articles'
import { Authors } from './collections/Authors'
import { Users } from './collections/Users'
import { Redirects } from './collections/Redirects'
import { References } from './collections/References'
import { RevisionRequests } from './collections/RevisionRequests'
import { ConceptHistory } from './collections/ConceptHistory'
import { DossierAssessments } from './collections/DossierAssessments'
import { DossierDecisions } from './collections/DossierDecisions'
import { Dossiers } from './collections/Dossiers'
import { Concepts } from './collections/Concepts'
import { EditorialDecisions } from './collections/EditorialDecisions'
import { Feedback } from './collections/Feedback'
import { ContactMessages } from './collections/ContactMessages'
import { NewsletterSubscribers } from './collections/NewsletterSubscribers'
import { LinkChecks } from './collections/LinkChecks'
import { QualitySamples } from './collections/QualitySamples'
import { Terms } from './collections/Terms'
import { Withdrawals } from './collections/Withdrawals'
import { ArticleChecklists } from './collections/ArticleChecklists'
import { REPORT_MIME_TYPES, ReviewReports } from './collections/ReviewReports'
import { drawSampleTask } from './editorial/drawSample'
import { purgeReportsTask } from './editorial/purgeReports'
import { resendEmail } from './email/resend'
import { explainRefusal } from './hooks/refusals'
import { logger } from './monitoring/logger'
import { Media, MEDIA_MAX_BYTES, MEDIA_MIME_TYPES } from './collections/Media'
import { ClassificationNodes } from './collections/ClassificationNodes'
import { InfoboxTemplates } from './collections/InfoboxTemplates'
import { NodeChanges } from './collections/NodeChanges'
import { NodeProposals } from './collections/NodeProposals'
import { NodeRelations } from './collections/NodeRelations'
import { TreeReleases } from './collections/TreeReleases'
import { TeamMembers } from './collections/TeamMembers'
import { Documents, DOCUMENT_MIME_TYPES } from './collections/Documents'
import { SiteSettings } from './globals/SiteSettings'
import { Home } from './globals/Home'
import { About } from './globals/About'
import { EditorialPolicy, TheoreticalFramework } from './globals/EditorialPolicy'
import { EditorialStandards } from './globals/EditorialStandards'
import { ar as strings } from './i18n/ar'
import { richTextEditor } from './lexical/editor'
import { auditLog } from './audit/plugin'
import { dashboard } from './dashboard/config'
import { runJobs } from './lib/jobsAccess'
import { checkLinksTask } from './links/check'
import { guardClientUploads } from './lib/clientUploadGuard'
import { lockJobStats } from './lib/lockJobStats'
import { revalidateEndpoint, withGlobalRevalidation, withRevalidation } from './lib/revalidate'
import {
  isPendingPrefix,
  mediaPlacement,
  PENDING_PREFIX,
  PUBLIC_PREFIX,
} from './lib/mediaPlacement'

/** Public R2 address of a stored file. Arabic and spaces stay in the key, percent-encoded here. */
const r2URL = ({ filename, prefix }: { filename: string; prefix?: string }) =>
  `${process.env.R2_PUBLIC_URL}/${[...(prefix?.split('/') ?? []), filename]
    .filter(Boolean)
    .map(encodeURIComponent)
    .join('/')}`

/** Through Payload's file route: finds the record by its (unique) filename, checks read access. */
const payloadFileURL = (collection: 'media' | 'documents') => (args: { filename: string }) =>
  `/api/${collection}/file/${encodeURIComponent(args.filename)}`

/**
 * Without a public R2 address (no custom domain yet), every file goes through Payload's file
 * route, which redirects to a short-lived signed link; the bucket itself stays private. With
 * one, approved media and documents come straight from it and pending media still go through
 * Payload (a WAF rule blocks `media/pending/` on the public domain; docs/OPERATIONS.md).
 */
const PUBLIC_R2 = Boolean(process.env.R2_PUBLIC_URL)

const mediaURL = ({ filename, prefix }: { filename: string; prefix?: string }) =>
  !PUBLIC_R2 || isPendingPrefix(prefix)
    ? payloadFileURL('media')({ filename })
    : r2URL({ filename, prefix })

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

// `lockJobStats`: Payload's own scheduling global, Super Admin only (src/lib/lockJobStats.ts).
export default buildConfig({
  admin: {
    user: Users.slug,
    // Not Gravatar, Payload's default: it would send a hash of each person's email there.
    avatar: 'default',
    importMap: {
      baseDir: path.resolve(dirname),
    },
    components: {
      graphics: {
        Icon: '/components/admin/Icon#Icon',
        Logo: '/components/admin/Logo#Logo',
      },
      providers: ['/components/admin/FontProvider#FontProvider'],
      // The menu in nine areas (P6-08), with the requests waiting on the person (P2-12) and the
      // import page (P6-01) in theirs.
      Nav: '/components/admin/nav/Nav#Nav',
      views: {
        import: {
          Component: '/components/admin/import/ImportView#ImportView',
          path: '/import',
          meta: { title: strings.import.title },
        },
      },
    },
    dashboard,
    meta: {
      titleSuffix: strings.admin.titleSuffix,
      description: strings.admin.description,
      icons: [{ rel: 'icon', type: 'image/png', url: '/brand/mark-brand.png' }],
    },
  },
  // Arabic-only admin (RTL is automatic for 'ar'). Add languages here when the UI goes multilingual.
  i18n: {
    supportedLanguages: { ar },
    // Payload's own wording has a spelling mistake here («أنشاء»).
    translations: { ar: { general: { createNew: 'إنشاء جديد' } } },
    fallbackLanguage: 'ar',
  },
  collections: [
    Users,
    Articles,
    RevisionRequests,
    Withdrawals,
    EditorialDecisions,
    Feedback,
    Concepts,
    Terms,
    ConceptHistory,
    Dossiers,
    DossierAssessments,
    DossierDecisions,
    ArticleChecklists,
    ReviewReports,
    QualitySamples,
    LinkChecks,
    Authors,
    Media,
    References,
    ClassificationNodes,
    InfoboxTemplates,
    NodeRelations,
    NodeProposals,
    NodeChanges,
    TreeReleases,
    Redirects,
    TeamMembers,
    ContactMessages,
    NewsletterSubscribers,
    Documents,
  ]
    .map(withRevalidation)
    // The raw API response is a developer's tab: one thing fewer over every form.
    .map((c) => ({ ...c, admin: { ...c.admin, hideAPIURL: true } })),
  // Site pages and settings (P1-17): read by the public, changed by the Super Admin.
  globals: [
    SiteSettings,
    Home,
    About,
    EditorialPolicy,
    TheoreticalFramework,
    EditorialStandards,
  ].map(withGlobalRevalidation),
  // Errors that are only logged reach the error reports too (src/monitoring).
  logger,
  // A refused save says why, in Arabic (src/hooks/refusals.ts).
  hooks: { afterError: [explainRefusal] },
  // Revalidation asked for by writes made outside the site's process (P3-20).
  endpoints: [revalidateEndpoint],
  // Background jobs: scheduled publishing of articles (`versions.drafts.schedulePublish`).
  // On Vercel a schedule calls `/api/payload-jobs/run` (vercel.json, docs/OPERATIONS.md).
  jobs: {
    access: { run: runJobs },
    // Nightly: the purge of review reports past their retention period (P2-23) and the check of
    // external links. Quarterly: the sample audited after publication (P5-07a).
    tasks: [purgeReportsTask, checkLinksTask, drawSampleTask],
  },
  // Invites and password resets go out through Resend when it is configured. Without a key
  // (local development, tests) Payload only logs each email's recipient and subject.
  ...(process.env.RESEND_API_KEY && {
    email: resendEmail({
      apiKey: process.env.RESEND_API_KEY,
      defaultFromAddress: process.env.EMAIL_FROM_ADDRESS || '',
      defaultFromName: strings.admin.shortName,
    }),
  }),
  // Shared rich-text editor (src/lexical/editor.ts).
  editor: richTextEditor,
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
  // Largest accepted upload, checked by the request parser and signed into direct R2 uploads.
  upload: { limits: { fileSize: MEDIA_MAX_BYTES } },
  plugins: [
    // Media files on Cloudflare R2 when its bucket is configured (production, previews);
    // local development without it keeps files on disk. R2 serves them from its public URL.
    // Browsers upload straight to R2 (`clientUploads`), past Vercel's 4.5 MB request limit;
    // the bucket's CORS policy must allow PUT from the site (docs/OPERATIONS.md).
    s3Storage({
      enabled: Boolean(process.env.R2_BUCKET),
      alwaysInsertFields: true,
      clientUploads: true,
      collections: {
        // Approved files from R2's public URL; pending ones (blocked there) through Payload's
        // file route, which checks read access and redirects to a short-lived signed link.
        media: {
          prefix: PUBLIC_PREFIX,
          generateFileURL: mediaURL,
          signedDownloads: { expiresIn: 300 },
        },
        // Confidential review reports: always through Payload's file route, which checks
        // read access, to a short-lived signed link; never on the public domain.
        'review-reports': {
          prefix: 'review-reports',
          generateFileURL: ({ filename }) =>
            `/api/review-reports/file/${encodeURIComponent(filename)}`,
          signedDownloads: { expiresIn: 300 },
        },
        documents: PUBLIC_R2
          ? { prefix: 'documents', disablePayloadAccessControl: true, generateFileURL: r2URL }
          : {
              prefix: 'documents',
              generateFileURL: payloadFileURL('documents'),
              signedDownloads: { expiresIn: 300 },
            },
      },
      bucket: process.env.R2_BUCKET || '',
      config: {
        credentials: {
          accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
          secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
        },
        region: 'auto',
        endpoint: process.env.R2_ENDPOINT,
        forcePathStyle: true,
      },
    }),
    // Sign direct uploads only for the types each collection accepts (no HTML/JS on the files domain).
    guardClientUploads({
      path: '/storage-s3-generate-signed-url',
      allowed: {
        media: MEDIA_MIME_TYPES,
        documents: DOCUMENT_MIME_TYPES,
        'review-reports': REPORT_MIME_TYPES,
      },
      folders: { media: PENDING_PREFIX },
      required: Boolean(process.env.R2_BUCKET),
    }),
    // Pending media in R2's blocked folder until approved (src/lib/mediaPlacement.ts).
    mediaPlacement({ enabled: Boolean(process.env.R2_BUCKET) }),
    // Audit log of every admin change and sign-in (src/audit). Before payload-totp, so the
    // log is behind its 2FA access check like everything else.
    auditLog(),
    // Must stay last: it wraps the access of every collection added before it.
    payloadTotp({
      collection: 'users',
      forceSetup: true,
      totp: { issuer: 'Muakepedia' },
      forceWhiteBackgroundOnQrCode: true,
    }),
  ],
}).then(lockJobStats)
