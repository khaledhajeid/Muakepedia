import { expect, type Page } from '@playwright/test'

/**
 * Opens «تفاصيل إضافية» in the article's sidebar, where its rarely used fields are folded away
 * (P6-08). The admin remembers it open, so a second visit may find it so.
 */
export async function openDetails(page: Page): Promise<void> {
  const inside = page.locator('#field-slug')
  const toggle = page
    .locator('.collapsible', { hasText: 'تفاصيل إضافية' })
    .locator('.collapsible__toggle')
  await expect(toggle).toBeVisible()
  await expect(async () => {
    if ((await toggle.getAttribute('class'))?.includes('--collapsed')) {
      await toggle.click({ timeout: 2_000 })
    }
    // The admin draws fields only once they are near the screen.
    await toggle.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await expect(inside).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 15_000 })
}
