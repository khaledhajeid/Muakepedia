import { test, expect, Page } from '@playwright/test'
import { login } from '../helpers/login'
import { seedTestUser, cleanupTestUser, testUser } from '../helpers/seedUser'

test.describe('Admin Panel', () => {
  // Shares one seeded user and page. Desktop only (see playwright.config.ts).
  test.describe.configure({ mode: 'serial' })
  // The seeded user is written to the local DATABASE_URL, so this suite only runs against a local server.
  test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'admin suite needs the local database')

  let page: Page

  test.beforeAll(async ({ browser }, testInfo) => {
    await seedTestUser()

    const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL })
    page = await context.newPage()

    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    await cleanupTestUser()
  })

  test('admin is Arabic, right-to-left and branded', async () => {
    await page.goto('/admin')
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar')
    await expect(page.locator('html')).toHaveAttribute('dir', /^rtl$/i)
    await expect(page).toHaveTitle(/لوحة تحرير موسوعة مُواكب/)
    await expect(page.locator('.mk-admin-icon').first()).toBeAttached()
  })

  test('can navigate to dashboard', async () => {
    await page.goto('/admin')
    await expect(page).toHaveURL(/\/admin$/)
    const dashboardArtifact = page.locator('span[title="لوحة التّحكّم"]').first()
    await expect(dashboardArtifact).toBeVisible()
  })

  test('can navigate to list view', async () => {
    await page.goto('/admin/collections/users')
    await expect(page).toHaveURL(/\/admin\/collections\/users(\?.*)?$/)
    const listViewArtifact = page.locator('h1', { hasText: 'المستخدمون' }).first()
    await expect(listViewArtifact).toBeVisible()
  })

  test('can navigate to edit view', async () => {
    await page.goto('/admin/collections/users/create')
    await expect(page).toHaveURL(/\/admin\/collections\/users\/[a-zA-Z0-9-_]+/)
    const editViewArtifact = page.locator('input[name="email"]')
    await expect(editViewArtifact).toBeVisible()
  })

  test('reference form shows the publication details of the chosen type', async () => {
    await page.goto('/admin/collections/references/create')
    // A book (the default) has a publisher, and no journal volume/issue pairing.
    await expect(page.locator('input[name="publisher"]')).toBeVisible()
    await expect(page.locator('input[name="issue"]')).toHaveCount(0)

    await page.locator('#field-type').click()
    await page.getByRole('option', { name: 'مقالة في دورية علمية' }).click()
    await expect(page.locator('input[name="issue"]')).toBeVisible()
    await expect(page.locator('input[name="containerTitle"]')).toBeVisible()
    await expect(page.locator('input[name="publisher"]')).toHaveCount(0)
  })

  test('a new article autosaves as a draft with its code and slug', async () => {
    const title = `مقالة تجريبية ${Date.now()}`
    await page.goto('/admin/collections/articles/create')
    await page.locator('#field-titleAr').fill(title)
    // Autosave creates the draft on the first change and moves to its edit URL.
    await expect(page).toHaveURL(/\/admin\/collections\/articles\/\d+/, { timeout: 15_000 })
    const id = page.url().match(/articles\/(\d+)/)![1]
    const latest = async () =>
      (await (await page.request.get(`/api/articles/${id}?draft=true&depth=0`)).json()) as {
        slug?: string
      }
    await expect
      .poll(async () => (await latest()).slug, { timeout: 15_000 })
      .toMatch(/^مقالة-تجريبية-\d+$/)
    await page.reload()
    await expect(page.locator('#field-code')).toHaveValue(/^MAA-\d{6}$/)
    await expect(page.locator('#field-slug')).toHaveValue(/^مقالة-تجريبية-\d+$/)
    // The editor's hidden floating parts must not widen the RTL page.
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0)
    await page.getByText('التصنيف', { exact: true }).click()
    await expect(page.locator('#field-primaryNode')).toBeVisible()
    expect((await page.request.delete(`/api/articles/${id}`)).ok()).toBe(true)
  })
})
