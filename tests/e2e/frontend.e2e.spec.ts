import { expect, test } from '@playwright/test'

import { expectNoA11yViolations } from '../helpers/a11y'

test.describe('Public site', () => {
  test('home page is Arabic, RTL and lists the domains', async ({ page }) => {
    const response = await page.goto('/')
    expect(response?.status()).toBe(200)
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(page.locator('h1').first()).toBeVisible()
    // The tree's approved domains, or the seven documented ones before the v0.1 release is
    // approved; other suites add approved test domains, so the count varies.
    const domains = page.locator('section[aria-labelledby="domains-heading"] li')
    expect(await domains.count()).toBeGreaterThan(0)
    await expect(domains.first().locator('[lang="en"]')).toHaveText(/^MAK-[A-Z]{3}$/)
  })

  test('search form submits to the Arabic search route', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('searchbox').fill('خلية')
    await page.getByRole('searchbox').press('Enter')
    await expect(page).toHaveURL(/\/%D8%A8%D8%AD%D8%AB\?q=/)
    await expect(page.locator('bdi')).toHaveText('خلية')
  })

  test('inner pages carry a masthead search field on wide screens', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/d/MAD-NOPE')
    const field = page.locator('header').getByRole('searchbox')
    await field.fill('خلية')
    await field.press('Enter')
    await expect(page).toHaveURL(/\/%D8%A8%D8%AD%D8%AB\?q=/)
    // The search page has its own field: the masthead keeps the icon only.
    await expect(page.locator('header').getByRole('searchbox')).toHaveCount(0)
    await expect(
      page.locator('header').getByRole('link', { name: 'البحث في الموسوعة' }),
    ).toBeVisible()
  })

  test('footer states the licence', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('footer a[rel="license"]')).toHaveAttribute(
      'href',
      'https://creativecommons.org/licenses/by-sa/4.0/deed.ar',
    )
  })

  test('theme toggle switches to dark and persists', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto('/')
    const toggle = page.getByRole('button', { name: 'الوضع الداكن' })
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await toggle.click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    for (const meta of await page.locator('meta[name="theme-color"]').all())
      await expect(meta).toHaveAttribute('content', '#1e1e24')
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    for (const meta of await page.locator('meta[name="theme-color"]').all())
      await expect(meta).toHaveAttribute('content', '#1e1e24')
  })

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`home page has no WCAG 2.2 AA violations (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme })
      await page.goto('/')
      await expectNoA11yViolations(page)
    })
  }

  test('search page has no WCAG 2.2 AA violations', async ({ page }) => {
    await page.goto('/%D8%A8%D8%AD%D8%AB?q=test')
    await expectNoA11yViolations(page)
  })
})
