import { withPayload } from '@payloadcms/next/withPayload'
import { withSentryConfig } from '@sentry/nextjs/config'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

import { arabicRewrites } from './src/lib/arabicRoutes'
import { securityHeaders } from './src/security/headers'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

// Media served from Cloudflare R2's public URL in production (P1-10).
const r2 = process.env.R2_PUBLIC_URL ? new URL(process.env.R2_PUBLIC_URL) : null

const nextConfig: NextConfig = {
  // `X-Powered-By` helps nobody but someone looking for a known fault.
  poweredByHeader: false,
  images: {
    // AVIF for browsers that take it: about a fifth lighter than WebP (P5-02).
    formats: ['image/avif', 'image/webp'],
    remotePatterns: r2
      ? [
          {
            protocol: r2.protocol.replace(':', '') as 'https' | 'http',
            hostname: r2.hostname,
            // Media sits under `media/` below the public URL, which may carry a path itself.
            pathname: `${r2.pathname.replace(/\/$/, '')}/media/**`,
          },
        ]
      : [],
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
      {
        pathname: '/brand/**',
      },
    ],
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  async headers() {
    return [
      ...securityHeaders(),
      // A font file never changes under its name (src/fonts/README.md): kept for a year.
      {
        source: '/fonts/:file*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ]
  },
  async rewrites() {
    return arabicRewrites()
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

// Error reports show our own code, not the minified one, when the build may upload its source maps
// (P5-07): production on Vercel, with the token the Sentry integration sets. The maps are then
// deleted from the build. Everything else the SDK would add to the build is off.
const uploadMaps = process.env.VERCEL_ENV === 'production' && Boolean(process.env.SENTRY_AUTH_TOKEN)

export default withSentryConfig(withPayload(nextConfig, { devBundleServerPackages: false }), {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  sourcemaps: { disable: !uploadMaps },
  release: { create: uploadMaps, finalize: uploadMaps },
  silent: !uploadMaps,
  telemetry: false,
  autoInstrument: false,
  buildTimeInstrumentation: false,
  routeManifestInjection: false,
  suppressOnRouterTransitionStartWarning: true,
  bundleSizeOptimizations: { excludeDebugStatements: true, excludeTracing: true },
  // A failed upload costs readable reports, not the deployment.
  errorHandler: (error) => console.warn('Sentry source maps:', error.message),
})
