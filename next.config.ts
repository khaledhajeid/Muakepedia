import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

import { arabicRewrites } from './src/lib/arabicRoutes'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

// Media served from Cloudflare R2's public URL in production (P1-10).
const r2 = process.env.R2_PUBLIC_URL ? new URL(process.env.R2_PUBLIC_URL) : null

const nextConfig: NextConfig = {
  images: {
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
  async rewrites() {
    return arabicRewrites()
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
