import { expect, type Page, test } from '@playwright/test'
import { getPayload, type Payload } from 'payload'

import config from '../../src/payload.config.js'
import { createFullArticle } from '../helpers/fullArticle'
import { login } from '../helpers/login'
import { testUser } from '../helpers/seedUser'

/*
 * The security headers in a browser (P5-05): each kind of page says what it should, and nothing
 * the pages need is blocked. The policies themselves are tested in tests/unit.
 */
test.describe('Security headers', () => {
  test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'needs the local database')
  test.describe.configure({ mode: 'serial', timeout: 90_000 })

  // Its own person: other suites sign `testUser` in at the same time.
  const user = { ...testUser, email: `e2e-security-${Date.now()}@example.test` }
  let payload: Payload
  let full: Awaited<ReturnType<typeof createFullArticle>>

  test.beforeAll(async () => {
    payload = await getPayload({ config })
    full = await createFullArticle(payload, `e2e-security-${Date.now()}`)
    await payload.create({
      collection: 'users',
      data: { ...user, role: 'superAdmin' },
      overrideAccess: true,
    })
  })
  test.afterAll(async () => {
    await payload?.delete({
      collection: 'users',
      where: { email: { equals: user.email } },
      overrideAccess: true,
    })
    await full?.cleanup()
  })

  /** What the page's policy blocked, from its first script on. */
  const watch = async (page: Page) => {
    const blocked: string[] = []
    await page.exposeFunction('reportBlocked', (what: string) => blocked.push(what))
    await page.addInitScript(() =>
      document.addEventListener('securitypolicyviolation', (e) =>
        (window as unknown as { reportBlocked: (what: string) => void }).reportBlocked(
          `${e.effectiveDirective} ${e.blockedURI} on ${location.pathname}`,
        ),
      ),
    )
    return blocked
  }

  test('every kind of answer carries its headers', async ({ request }) => {
    for (const [path, policy] of [
      ['/', "script-src 'self' 'unsafe-inline'"],
      ['/no-such-page', "script-src 'self' 'unsafe-inline'"],
      ['/admin/login', "script-src 'nonce-"],
      ['/api/articles?limit=1', "default-src 'none'"],
    ] as const) {
      const headers = (await request.get(path)).headers()
      expect(headers['content-security-policy'], path).toContain(policy)
      expect(headers['content-security-policy'], path).toContain("frame-ancestors 'self'")
      expect(headers['strict-transport-security'], path).toContain('max-age=63072000')
      expect(headers['x-content-type-options'], path).toBe('nosniff')
      expect(headers['x-frame-options'], path).toBe('SAMEORIGIN')
      expect(headers['referrer-policy'], path).toBe('strict-origin-when-cross-origin')
      expect(headers['x-powered-by'], path).toBeUndefined()
    }
  })

  test('nothing a reader’s page needs is blocked', async ({ page }) => {
    const blocked = await watch(page)
    for (const path of ['/', full.paths.article, full.paths.concept, '/التصنيف', '/بحث']) {
      await page.goto(encodeURI(path))
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
      await page.waitForLoadState('load')
    }
    // Turnstile, which loads with the leaf.
    await page.goto(encodeURI(full.paths.article))
    const script = page.waitForRequest('https://challenges.cloudflare.com/**')
    await page.getByRole('button', { name: 'اقترح تعديلًا' }).first().click()
    await script
    expect(blocked).toEqual([])
  })

  test('nothing the admin needs is blocked, and a script without the nonce is', async ({
    page,
  }) => {
    const blocked = await watch(page)
    await login({ page, user })
    for (const [collection, field] of [
      ['media', 'alt'],
      ['articles', 'titleAr'],
    ]) {
      await page.goto(`/admin/collections/${collection}/create`)
      await expect(page.locator(`#field-${field}`)).toBeEditable()
    }
    // The code editor of a JSON field, which comes from outside.
    const { docs } = await payload.find({
      collection: 'references',
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    await page.goto(`/admin/collections/references/${docs[0]!.id}`)
    await expect(page.locator('.monaco-editor').first()).toBeVisible({ timeout: 30_000 })
    expect(blocked).toEqual([])

    const ran = await page.evaluate(async () => {
      const box = document.createElement('div')
      box.innerHTML = `<img src="data:," onerror="window.injected = true">`
      document.body.append(box)
      await new Promise((resolve) => setTimeout(resolve, 500))
      return 'injected' in window
    })
    expect(ran).toBe(false)
    expect(blocked.join()).toContain('script-src-attr inline')
  })
})

test('the uptime check is answered by the site itself, not by the API', async ({ request }) => {
  const response = await request.get('/api/health')
  expect(response.status()).toBe(200)
  expect(await response.json()).toEqual({ status: 'ok' })
  expect(response.headers()['cache-control']).toContain('no-store')
})
