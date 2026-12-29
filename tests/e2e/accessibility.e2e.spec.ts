import { type BrowserContext, expect, type Page, test } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { expectNoA11yViolations } from '../helpers/a11y'
import { createFullArticle } from '../helpers/fullArticle'

/*
 * WCAG 2.2 AA on pages as full as they get (P5-03; docs/ACCESSIBILITY.md): an article with every
 * block, and the pages around it, in each way a reader can set them, with each leaf open, and
 * from the keyboard. What only a person can judge is in that document's screen-reader round.
 */
test.describe('Accessibility', () => {
  test.describe.configure({ mode: 'default' })
  test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'needs the local database')

  let full: Awaited<ReturnType<typeof createFullArticle>>
  let context: BrowserContext
  let page: Page

  test.beforeAll(async ({ browser }, testInfo) => {
    test.setTimeout(120_000)
    full = await createFullArticle(await getPayload({ config }), `e2e-a11y-${Date.now()}`)
    context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      locale: 'ar',
      reducedMotion: 'reduce',
    })
    const blank = '<!doctype html><html lang="ar"><title>مشغّل</title><body></body></html>'
    await context.route('https://www.youtube-nocookie.com/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: blank }),
    )
    await context.route('https://challenges.cloudflare.com/**', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: `window.turnstile = { render(el) { el.textContent = 'تحقق'; return 'w' }, reset() {}, remove() {} }`,
      }),
    )
    page = await context.newPage()
  })

  test.afterAll(async () => {
    await context?.close()
    await full?.cleanup()
  })

  const open = async (path: string, width = 1280) => {
    await page.setViewportSize({ width, height: 800 })
    const response = await page.goto(encodeURI(path))
    expect(response?.status()).toBe(200)
  }
  const set = (attributes: Record<string, string>) =>
    page.evaluate((a) => Object.assign(document.documentElement.dataset, a), attributes)

  for (const kind of ['article', 'version', 'author', 'concept', 'dossier', 'node'] as const) {
    test(`${kind} page: both themes, high contrast, and the largest text at 320px`, async () => {
      test.setTimeout(60_000)
      await open(full.paths[kind])
      for (const theme of ['light', 'dark']) {
        for (const contrast of ['normal', 'more']) {
          await set({ theme, contrast })
          await expectNoA11yViolations(page)
        }
      }
      await open(full.paths[kind], 320)
      await expectNoA11yViolations(page)
      await set({ textSize: 'largest' })
      await expectNoA11yViolations(page)
    })
  }

  test('the reader’s own text spacing cuts nothing off (1.4.12)', async () => {
    await open(full.paths.article, 320)
    await page.addStyleTag({
      content: `* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important }
        p { margin-bottom: 2em !important }`,
    })
    await expectNoA11yViolations(page)
    const cut = await page
      .locator('main :is(p, a, button, h1, h2, h3, li, dd, dt, figcaption)')
      .evaluateAll((all) =>
        all
          .filter((e) => {
            const s = getComputedStyle(e)
            const clips = /hidden|clip/.test(s.overflowX + s.overflowY)
            return clips && e.clientHeight > 1 && e.scrollHeight > e.clientHeight + 2
          })
          .map((e) => e.className),
      )
    expect(cut).toEqual([])
  })

  test('the leaves, open, on wide and narrow screens', async () => {
    test.setTimeout(90_000)
    for (const width of [1280, 320]) {
      await open(full.paths.article, width)
      const bar = page.getByRole('group', { name: 'أدوات المقالة' })
      for (const name of ['استشهد', 'العرض', 'اقترح تعديلًا']) {
        const button = bar.getByRole('button', { name })
        await button.click()
        const leaf = page.getByRole('dialog')
        await expect(leaf).toBeVisible()
        if (name === 'اقترح تعديلًا') {
          // Sent empty: each field says what it needs, and the first takes the focus.
          await leaf.locator('button[type="submit"]').click()
          await expect(leaf.getByLabel('الاسم')).toBeFocused()
          await expect(leaf.getByLabel('الاسم')).toHaveAccessibleDescription(/هذا الحقل مطلوب/)
        }
        await expectNoA11yViolations(page)
        await page.keyboard.press('Escape')
        await expect(button).toBeFocused()
      }
    }
    // The menu and the contents, folded on a narrow screen.
    await page.getByRole('button', { name: 'القائمة' }).click()
    await page.locator('.mk-toc summary').click()
    await expectNoA11yViolations(page)
  })

  test('the skip link moves the focus itself into the content', async () => {
    await open(full.paths.article)
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(page.locator('main')).toBeFocused()
    await expect(page.locator('main')).toHaveCSS('outline-style', 'none')
  })

  test('a note opens from the keyboard, takes the focus and gives it back', async () => {
    await open(full.paths.article)
    const call = page.locator('.mk-fn-ref a').first()
    await call.focus()
    await page.keyboard.press('Enter')
    const leaf = page.locator('.mk-gloss')
    await expect(leaf).toBeFocused()
    await expect(call).toHaveAttribute('aria-expanded', 'true')
    await expectNoA11yViolations(page)
    await page.keyboard.press('Escape')
    await expect(leaf).toBeHidden()
    await expect(call).toBeFocused()
  })

  test('the search suggestions are announced and walked by arrows', async () => {
    await page.route('**/search/suggest?*', (route) =>
      route.fulfill({
        json: { hits: [{ href: full.paths.article, title: 'البناء الضوئي', kind: 'article' }] },
      }),
    )
    await open('/بحث')
    const field = page.locator('main').getByRole('combobox')
    await field.fill('البناء')
    await expect(field).toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator('main form p[aria-live]')).toHaveText('اقتراح واحد')
    await field.press('ArrowDown')
    const option = page.getByRole('option').first()
    await expect(option).toHaveAttribute('aria-selected', 'true')
    await expect(field).toHaveAttribute('aria-activedescendant', (await option.getAttribute('id'))!)
    await expectNoA11yViolations(page)
  })

  test('the keyboard reaches everything on the article, in view and marked', async () => {
    test.setTimeout(90_000)
    for (const width of [1280, 320]) {
      await open(full.paths.article, width)
      const problems: string[] = []
      const seen: string[] = []
      for (let i = 0; i < 250; i++) {
        await page.keyboard.press('Tab')
        const stop = await page.evaluate(() => {
          const e = document.activeElement as HTMLElement | null
          if (!e || e === document.body) return null
          const box = e.getBoundingClientRect()
          const x = Math.min(Math.max(box.left + box.width / 2, 0), innerWidth - 1)
          const top = [box.top + 3, box.top + box.height / 2, box.bottom - 3].some((y) => {
            const hit = document.elementFromPoint(x, y)
            return hit && (e.contains(hit) || hit.contains(e))
          })
          const ring = getComputedStyle(e)
          // A field shows its focus on its row's baseline; the rest take the ring.
          const marked =
            ring.outlineStyle !== 'none' || e.matches('input, textarea, select, iframe')
          const label = `${e.tagName}.${e.className} «${(e.textContent ?? '').trim().slice(0, 30)}»`
          // The player is another document: its box is what can be checked, not its inside.
          return { label, marked, top: top || e.matches('iframe') }
        })
        if (!stop) break
        seen.push(stop.label)
        if (!stop.marked) problems.push(`2.4.7 no focus mark: ${stop.label}`)
        if (!stop.top) problems.push(`2.4.11 focus hidden: ${stop.label}`)
      }
      expect(problems).toEqual([])
      // First the way past the masthead; the wide table and equation are stops; no trap.
      expect(seen[0]).toContain('انتقل إلى المحتوى')
      expect(seen.some((s) => s.includes('mk-table__scroll'))).toBe(true)
      expect(seen.some((s) => s.includes('mk-formula--display'))).toBe(true)
      expect(seen.length).toBeLessThan(250)
    }
  })
})
