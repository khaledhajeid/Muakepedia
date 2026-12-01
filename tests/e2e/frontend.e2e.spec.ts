import { expect, test } from '@playwright/test'

import { expectNoA11yViolations } from '../helpers/a11y'

test.describe('Public site', () => {
  test('home page loads', async ({ page }) => {
    const response = await page.goto('/')
    expect(response?.status()).toBe(200)
    await expect(page.locator('h1').first()).toBeVisible()
  })

  // Enabled once the real RTL shell lands (P0-15 / P3-01); the template page is not representative.
  test.fixme('home page has no WCAG 2.2 AA violations', async ({ page }) => {
    await page.goto('/')
    await expectNoA11yViolations(page)
  })
})
