import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'
import { Secret, TOTP } from 'otpauth'

export interface LoginOptions {
  page: Page
  serverURL?: string
  user: {
    email: string
    password: string
    totpSecret?: string
  }
}

/**
 * Logs the user into the admin panel via the login page.
 */
export async function login({ page, serverURL = '', user }: LoginOptions): Promise<void> {
  await page.goto(`${serverURL}/admin/login`)

  await page.fill('#field-email', user.email)
  await page.fill('#field-password', user.password)
  await page.click('button[type="submit"]')

  // Second factor: payload-totp sends the session to its verify view.
  if (user.totpSecret) {
    await page.waitForURL(/\/admin\/verify-totp/)
    const code = new TOTP({ secret: Secret.fromBase32(user.totpSecret) }).generate()
    // The OTP boxes focus the first one once hydrated; typing earlier is lost.
    await expect(page.locator('input:not([name="token"])').first()).toBeFocused()
    await page.keyboard.type(code)
  }

  await page.waitForURL(/\/admin$/)

  const dashboardArtifact = page.locator('span[title="لوحة التّحكّم"]')
  await expect(dashboardArtifact).toBeVisible()
}
