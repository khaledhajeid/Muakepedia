import { createHash } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

import { describe, expect, it } from 'vitest'

import { parseVideoUrl } from '@/lexical/video'
import {
  adminPolicy,
  PAYLOAD_THEME_SCRIPT,
  publicPolicy,
  securityHeaders,
  VIDEO_PLAYERS,
} from '@/security/headers'

const production = { NODE_ENV: 'production', VERCEL_ENV: 'production' }
const directive = (policy: string, name: string) =>
  policy
    .split('; ')
    .find((d) => d.startsWith(`${name} `))
    ?.split(' ')
    .slice(1)

describe('Security headers (P5-05)', () => {
  it('the admin runs only scripts with the request’s nonce, never inline or eval', () => {
    const scripts = directive(adminPolicy('abc', production), 'script-src')
    expect(scripts).toEqual(["'nonce-abc'", PAYLOAD_THEME_SCRIPT, "'strict-dynamic'"])
  })

  it('allows Payload’s own theme script by its current hash', async () => {
    const file = `${realpathSync('node_modules/@payloadcms/next')}/dist/layouts/Root/ResolveThemeOnClient.js`
    const { ResolveThemeOnClient } = await import(/* @vite-ignore */ pathToFileURL(file).href)
    const script = ResolveThemeOnClient({ serverTheme: 'light' }).props.dangerouslySetInnerHTML
    const hash = createHash('sha256').update(script.__html).digest('base64')
    expect(PAYLOAD_THEME_SCRIPT).toBe(`'sha256-${hash}'`)
  })

  it('reaches stored files at their public address and at R2, by origin only', () => {
    const env = {
      ...production,
      R2_PUBLIC_URL: 'https://media.example.org/files',
      R2_ENDPOINT: 'https://account.r2.cloudflarestorage.com',
    }
    const origins = ['https://media.example.org', 'https://account.r2.cloudflarestorage.com']
    for (const policy of [publicPolicy(env), adminPolicy('abc', env)]) {
      expect(directive(policy, 'img-src')).toEqual(expect.arrayContaining(origins))
    }
    expect(directive(adminPolicy('abc', env), 'connect-src')).toEqual(["'self'", ...origins])
    // Readers' pages send nothing anywhere else.
    expect(directive(publicPolicy(env), 'connect-src')).toEqual(["'self'"])
  })

  it('lets both sites send error reports to the project’s address, and no key in the policy', () => {
    const env = { ...production, NEXT_PUBLIC_SENTRY_DSN: 'https://key@o1.ingest.de.sentry.io/2' }
    for (const policy of [publicPolicy(env), adminPolicy('abc', env)]) {
      expect(directive(policy, 'connect-src')).toContain('https://o1.ingest.de.sentry.io')
      expect(policy).not.toContain('key@')
    }
  })

  it('frames every video player the editor accepts', () => {
    for (const url of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://vimeo.com/76979871',
      'https://customer-abc123.cloudflarestream.com/5d5bc37ffcf54c9b82e996823bffbb81/watch',
      'https://watch.cloudflarestream.com/5d5bc37ffcf54c9b82e996823bffbb81',
      'https://iframe.mediadelivery.net/play/759/eb1c4f77-0cda-46be-b47d-1118ad7c2ffe',
    ]) {
      const { origin } = new URL(parseVideoUrl(url)!.embedUrl)
      const any = origin.replace(/\/\/[^.]+/, '//*')
      expect(VIDEO_PLAYERS.includes(origin) || VIDEO_PLAYERS.includes(any), url).toBe(true)
    }
  })

  it('opens to Vercel’s toolbar on previews and to eval in development, nowhere else', () => {
    for (const make of [publicPolicy, (env: typeof production) => adminPolicy('abc', env)]) {
      expect(make(production)).not.toMatch(/vercel|unsafe-eval|ws:/)
      expect(make({ ...production, VERCEL_ENV: 'preview' })).toContain('https://vercel.live')
      expect(make({ ...production, NODE_ENV: 'development' })).toContain("'unsafe-eval'")
    }
  })

  it('leaves the admin’s policy to the proxy', () => {
    const rule = securityHeaders(production).find((r) => r.source.includes('?!'))!
    const matches = (path: string) => new RegExp(`^${rule.source}$`).test(path)
    expect(['/', '/tree', '/administration', '/مقالة/أ'].map(matches)).toEqual(Array(4).fill(true))
    expect(['/admin', '/admin/login', '/api/media'].map(matches)).toEqual(Array(3).fill(false))
  })
})
