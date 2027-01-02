import { expect, type Page, test } from '@playwright/test'
import { getPayload, type RequiredDataFromCollectionSlug } from 'payload'

import config from '../../src/payload.config.js'
import { expectNoA11yViolations } from '../helpers/a11y'
import { publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/**
 * A section is in the footer exactly when its page has something on it (P3-21): the page
 * shows its empty notice (`[data-empty]`) when it hasn't, and the footer leaves it out.
 */
async function expectListedWhenFilled(page: Page, name: string, href: string) {
  const link = page.locator('footer').getByRole('link', { name, exact: true })
  if (await page.locator('main [data-empty]').count()) await expect(link).toHaveCount(0)
  else await expect(link).toHaveAttribute('href', href)
}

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
    await expect(domains.first()).toHaveAttribute('data-code', /^MAK-[A-Z]{3}$/)
    await expect(domains.first()).not.toBeEmpty()
  })

  test('search form submits to the Arabic search route', async ({ page }) => {
    await page.goto('/')
    // The field is a combobox: it suggests entries as the reader types (P3-13).
    await page.getByRole('combobox').fill('خلية')
    await page.getByRole('combobox').press('Enter')
    await expect(page).toHaveURL(/\/%D8%A8%D8%AD%D8%AB\?q=/)
    // The page keeps the words in its own field (with no search server, it says so).
    await expect(page.getByRole('combobox')).toHaveValue('خلية')
  })

  test('a code typed into search goes straight to its entry', async ({ page }) => {
    await page.goto('/%D8%A7%D9%84%D8%AA%D8%B5%D9%86%D9%8A%D9%81')
    const node = page.locator('main a[href^="/التصنيف/MAK-"]').first()
    test.skip(!(await node.count()), 'no public node to look up')
    const href = (await node.getAttribute('href')) as string
    const code = href.split('/').pop() as string
    const response = await page.goto(`/%D8%A8%D8%AD%D8%AB?q=${code.toLowerCase()}`)
    expect(response?.status()).toBe(200)
    await expect(page).toHaveURL(new RegExp(`${encodeURI(href)}$`))
  })

  test('inner pages carry a masthead search field on wide screens', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const icon = page.locator('header').getByRole('link', { name: 'البحث في الموسوعة' })
    // A page that isn't there carries its own field: the masthead keeps the icon only.
    await page.goto('/d/MAD-NOPE')
    await expect(page.locator('main').getByRole('combobox')).toBeVisible()
    await expect(page.locator('header').getByRole('combobox')).toBeHidden()
    await expect(icon).toBeVisible()
    await page.goto('/%D8%A7%D9%84%D8%AA%D8%B5%D9%86%D9%8A%D9%81')
    const field = page.locator('header').getByRole('combobox')
    await field.fill('خلية')
    await field.press('Enter')
    await expect(page).toHaveURL(/\/%D8%A8%D8%AD%D8%AB\?q=/)
    // The search page has its own field: the masthead keeps the icon only.
    await expect(page.locator('header').getByRole('combobox')).toHaveCount(0)
    await expect(icon).toBeVisible()
  })

  test('classification tree page opens branches by keyboard and filters', async ({ page }) => {
    const response = await page.goto('/%D8%A7%D9%84%D8%AA%D8%B5%D9%86%D9%8A%D9%81')
    expect(response?.status()).toBe(200)
    await expect(page.locator('h1')).toHaveText('شجرة التصنيف المعرفي')
    // Reached from the masthead's sections on wide screens, marked as the current page.
    if ((page.viewportSize()?.width ?? 0) >= 768)
      await expect(
        page.locator('header').getByRole('link', { name: 'شجرة التصنيف' }),
      ).toHaveAttribute('aria-current', 'page')

    // Built at deploy time (ISR): before the tree's release is approved it says so.
    const tree = page.locator('ul[aria-label="مداخل شجرة التصنيف"]')
    if (!(await tree.count())) {
      await expect(page.getByText('شجرة التصنيف قيد الاعتماد')).toBeVisible()
      return
    }

    // A branch with children is a disclosure: Enter closes and reopens it.
    const branch = tree.locator('details > summary').first()
    if (await branch.count()) {
      const wasOpen = await branch.evaluate((s) => (s.parentElement as HTMLDetailsElement).open)
      await branch.focus()
      await page.keyboard.press('Enter')
      await expect
        .poll(() => branch.evaluate((s) => (s.parentElement as HTMLDetailsElement).open))
        .toBe(!wasOpen)
      await page.keyboard.press('Enter')
      await expect
        .poll(() => branch.evaluate((s) => (s.parentElement as HTMLDetailsElement).open))
        .toBe(wasOpen)
    }

    const code = (await tree.locator('[lang="en"]').first().innerText()).trim()
    await page.getByLabel('تصفية الشجرة').fill(code)
    await expect(page.getByRole('region', { name: 'نتائج التصفية' })).toContainText(code)
  })

  test('a tree row leads to its node page, within the tree section', async ({ page }) => {
    await page.goto('/%D8%A7%D9%84%D8%AA%D8%B5%D9%86%D9%8A%D9%81')
    const first = page.locator('ul[aria-label="مداخل شجرة التصنيف"] a').first()
    test.skip(!(await first.count()), 'no approved node yet')
    const name = (await first.innerText()).trim()
    await first.click()
    await expect(page).toHaveURL(/\/%D8%A7%D9%84%D8%AA%D8%B5%D9%86%D9%8A%D9%81\/MAK-[A-Z]{3}$/)
    await expect(page.locator('h1')).toHaveText(name)
    await expect(
      page.getByRole('navigation', { name: 'مسار التصنيف' }).getByRole('link', {
        name: 'شجرة التصنيف',
      }),
    ).toBeVisible()
    if ((page.viewportSize()?.width ?? 0) >= 768)
      await expect(
        page
          .getByRole('navigation', { name: 'أقسام الموسوعة' })
          .getByRole('link', { name: 'شجرة التصنيف' }),
      ).toHaveAttribute('aria-current', 'true')
    await expectNoA11yViolations(page)
  })

  test('an unknown node code is not found', async ({ page }) => {
    const response = await page.goto('/%D8%A7%D9%84%D8%AA%D8%B5%D9%86%D9%8A%D9%81/MAK-NOPE')
    expect(response?.status()).toBe(404)
  })

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`classification tree page has no WCAG 2.2 AA violations (${colorScheme})`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme })
      await page.goto('/%D8%A7%D9%84%D8%AA%D8%B5%D9%86%D9%8A%D9%81')
      await expectNoA11yViolations(page)
    })
  }

  test('A–Z index page is a masthead section once filled, its letters lead to their groups', async ({
    page,
  }) => {
    const response = await page.goto('/%D8%A7%D9%84%D9%81%D9%87%D8%B1%D8%B3')
    expect(response?.status()).toBe(200)
    await expect(page.locator('h1')).toHaveText('الفهرس الألفبائي')
    // With no published article it says the index fills as they come, and is no section yet.
    const letters = page.getByRole('navigation', { name: 'حروف الفهرس' })
    if (!(await letters.count())) {
      await expect(page.getByText('لم تُنشر مقالات بعد')).toBeVisible()
      await expect(page.locator('header a[href="/الفهرس"]')).toHaveCount(0)
      return
    }
    await expect(page.locator('header a[aria-current="page"]').first()).toHaveText('الفهرس')
    const link = letters.locator('a').first()
    const target = (await link.getAttribute('href')) as string
    await link.click()
    await expect(page).toHaveURL(new RegExp(`${encodeURI(target.slice(1))}$`))
    const group = page.locator(`[id="${target.slice(1)}"]`)
    await expect(group).toBeInViewport()
    await expect(group.locator('xpath=ancestor::section').locator('li a').first()).toBeVisible()
  })

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`A–Z index page has no WCAG 2.2 AA violations (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme })
      await page.goto('/%D8%A7%D9%84%D9%81%D9%87%D8%B1%D8%B3')
      await expectNoA11yViolations(page)
    })
  }

  test('authors page is a footer section once it lists an author', async ({ page }) => {
    const response = await page.goto('/%D8%A7%D9%84%D9%85%D8%A4%D9%84%D9%81%D9%88%D9%86')
    expect(response?.status()).toBe(200)
    await expect(page.locator('h1')).toHaveText('المؤلفون')
    await expectListedWhenFilled(page, 'المؤلفون', '/المؤلفون')
  })

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`authors page has no WCAG 2.2 AA violations (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme })
      await page.goto('/%D8%A7%D9%84%D9%85%D8%A4%D9%84%D9%81%D9%88%D9%86')
      await expectNoA11yViolations(page)
    })
  }

  const ABOUT = encodeURI('/عن-الموسوعة')

  test('about page is a footer section once it has text, and shows no email', async ({ page }) => {
    const response = await page.goto(ABOUT)
    expect(response?.status()).toBe(200)
    // The title is the Super Admin's to edit; the page has one.
    await expect(page.locator('h1')).toHaveCount(1)
    await expectListedWhenFilled(page, 'عن الموسوعة', '/عن-الموسوعة')
    // Team members' addresses never reach the page (only the site's contacts, in the footer).
    await expect(page.locator('main a[href^="mailto:"]')).toHaveCount(0)
  })

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`about page has no WCAG 2.2 AA violations (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme })
      await page.goto(ABOUT)
      await expectNoA11yViolations(page)
    })
  }

  const POLICIES = encodeURI('/السياسات')

  test('policies page is a footer section once published, and leads to each document', async ({
    page,
  }) => {
    const response = await page.goto(POLICIES)
    expect(response?.status()).toBe(200)
    await expect(page.locator('h1')).toHaveText('السياسات والمنهج')
    await expectListedWhenFilled(page, 'السياسات والمنهج', '/السياسات')
    // Documents appear only once published; follow one when there is.
    const doc = page.locator('#documents ~ ul a, section[aria-labelledby="documents"] li a').first()
    if (await doc.count()) {
      await doc.click()
      await expect(page.locator('h1')).toHaveCount(1)
      await expect(page.getByRole('heading', { name: 'سجل الإصدارات' })).toBeVisible()
      await expect(page.locator('[aria-current="true"]').first()).toContainText('هذا الإصدار')
      await expectNoA11yViolations(page)
    }
  })

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`policies page has no WCAG 2.2 AA violations (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme })
      await page.goto(POLICIES)
      await expectNoA11yViolations(page)
    })
  }

  const CONTACT = encodeURI('/اتصل-بنا')

  test('contact page is a footer section with its form once Turnstile is configured', async ({
    page,
  }) => {
    const response = await page.goto(CONTACT)
    expect(response?.status()).toBe(200)
    await expect(page.locator('h1')).toHaveText('اتصل بنا')
    // The form is on with Turnstile's keys (CI's test keys), so the page is never empty and the
    // footer lists it, channels or not; Turnstile waits for the reader.
    await expect(page.locator('main [data-empty]')).toHaveCount(0)
    await expectListedWhenFilled(page, 'اتصل بنا', '/اتصل-بنا')
    await expect(page.getByRole('heading', { name: 'راسلنا' })).toBeVisible()
    await expect(page.locator('main form')).toHaveCount(1)
    await expect(page.getByRole('group', { name: 'التحقق من الإرسال' })).toHaveCount(0)
  })

  test('a reader writes to the editorial office and the message reaches the inbox', async ({
    browser,
  }, testInfo) => {
    // One project sends: messages from one address are rate-limited.
    test.skip(testInfo.project.name !== 'chromium', 'writes to the database')
    const payload = await getPayload({ config })
    const subject = `سؤال من الاختبار ${Date.now()}`
    const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL })
    // Turnstile stands in on the page (it hands over a token at once); the server still asks
    // Cloudflare's siteverify with the test secret.
    await context.route('https://challenges.cloudflare.com/turnstile/v0/api.js*', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: `window.turnstile = {
          render(el, o) { el.textContent = 'تحقق'; setTimeout(() => o.callback('XXXX.DUMMY.TOKEN.XXXX')); return 'w' },
          reset() {}, remove() {},
        }`,
      }),
    )
    try {
      const page = await context.newPage()
      await page.goto(CONTACT)
      const form = page.locator('main form')
      await form.getByLabel('الاسم').fill('قارئة')
      await form.getByLabel('بريدك الإلكتروني').fill('reader@example.com')
      await form.getByLabel('الموضوع').fill(subject)
      await form.getByLabel('الرسالة').fill('متى تُنشر مقالة البصريات؟')
      await expect(form.getByRole('group', { name: 'التحقق من الإرسال' })).toHaveText('تحقق')
      await expectNoA11yViolations(page)
      await page.screenshot({ path: testInfo.outputPath('contact-form.png'), fullPage: true })
      await form.getByRole('button', { name: 'أرسل الرسالة' }).click()
      // The message takes the focus its form had (P5-03).
      await expect(page.getByText('وصلت رسالتك. شكرًا لك، وسنرد عليك على بريدك.')).toBeFocused()

      const { docs } = await payload.find({
        collection: 'contact-messages',
        where: { subject: { equals: subject } },
        depth: 0,
        overrideAccess: true,
      })
      expect(docs).toHaveLength(1)
      expect(docs[0]).toMatchObject({
        recipient: 'office',
        name: 'قارئة',
        email: 'reader@example.com',
        message: 'متى تُنشر مقالة البصريات؟',
        status: 'new',
      })
    } finally {
      await context.close()
      await payload.delete({
        collection: 'contact-messages',
        where: { subject: { equals: subject } },
        overrideAccess: true,
      })
    }
  })

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`contact page has no WCAG 2.2 AA violations (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme })
      await page.goto(CONTACT)
      await expectNoA11yViolations(page)
    })
  }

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
    // With sections in the masthead, phones switch the theme from the menu.
    const menu = page.getByRole('button', { name: 'القائمة' })
    if (await menu.isVisible()) await menu.click()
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

test.describe('Error pages', () => {
  test('an unknown address is a 404 in the site frame, with the search and the ways on', async ({
    page,
  }) => {
    for (const path of ['/no-such-page', '/%D8%BA%D9%8A%D8%B1-%D9%85%D9%88%D8%AC%D9%88%D8%AF/x']) {
      const response = await page.goto(path)
      expect(response?.status()).toBe(404)
      await expect(page.locator('h1')).toHaveText('الصفحة غير موجودة')
      await expect(page).toHaveTitle(/^الصفحة غير موجودة — /)
      await expect(page.locator('footer')).toBeVisible()
      const main = page.locator('main')
      await expect(main.getByRole('search')).toBeVisible()
      const ways = main.getByRole('navigation', { name: 'طرق أخرى' })
      await expect(ways.getByRole('link', { name: 'شجرة التصنيف' })).toHaveAttribute(
        'href',
        '/التصنيف',
      )
      // The index is a way on once it is a section of the site, i.e. lists an article.
      const listed = await page.locator('footer').getByRole('link', { name: 'الفهرس' }).count()
      await expect(ways.getByRole('link', { name: 'الفهرس' })).toHaveCount(listed)
    }
    // The search on the page leads to the search page.
    const field = page.locator('main').getByRole('combobox')
    await field.fill('خلية')
    await field.press('Enter')
    await expect(page).toHaveURL(/\/%D8%A8%D8%AD%D8%AB\?q=/)
  })

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`the 404 page has no WCAG 2.2 AA violations (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme })
      await page.goto('/no-such-page')
      await expectNoA11yViolations(page)
    })
  }

  test("a hand-made redirect leads on; an archived article's addresses show its tombstone", async ({
    page,
  }, testInfo) => {
    // Seeds through Payload: one project only, so two workers never push the dev schema at once
    // (the admin suite is desktop-only for the same reason).
    test.skip(testInfo.project.name !== 'chromium', 'seeds the database')
    const payload = await getPayload({ config })
    const stamp = Date.now()
    const tag = `e2e-tombstone-${stamp}`
    const { next: nextCode, issued } = codeMaker()
    const node = await payload.create({
      collection: 'classification-nodes',
      data: {
        code: nextCode(),
        nameAr: `مدخل ${tag}`,
        nameEn: `Node ${tag}`,
        level: 'L1',
        status: 'approved',
      } as RequiredDataFromCollectionSlug<'classification-nodes'>,
      overrideAccess: true,
    })
    const from = `/${tag}`
    try {
      await payload.create({
        collection: 'redirects',
        data: { from, targetType: 'path', toPath: '/عن-الموسوعة' },
        overrideAccess: true,
      })
      await page.goto(from)
      await expect(page).toHaveURL(
        /\/%D8%B9%D9%86-%D8%A7%D9%84%D9%85%D9%88%D8%B3%D9%88%D8%B9%D8%A9$/,
      )

      // A merged node's page leads on to the node it was merged into (its Arabic path is
      // percent-encoded in the Location header, or the server answers 500).
      const merged = await payload.create({
        collection: 'classification-nodes',
        data: {
          code: nextCode(),
          nameAr: `مدخل مدمج ${tag}`,
          nameEn: `Merged ${tag}`,
          level: 'L1',
          status: 'approved',
        } as RequiredDataFromCollectionSlug<'classification-nodes'>,
        overrideAccess: true,
      })
      await payload.update({
        collection: 'classification-nodes',
        id: merged.id,
        data: { status: 'archived', mergedInto: node.id },
        overrideAccess: true,
      })
      const moved = await page.goto(encodeURI(`/التصنيف/${merged.code}`))
      expect(moved?.status()).toBe(200)
      await expect(page).toHaveURL(new RegExp(`${encodeURI(`/التصنيف/${node.code}`)}$`))

      const article = await payload.create({
        collection: 'articles',
        data: {
          titleAr: `مقالة مؤرشفة ${tag}`,
          slug: `مؤرشفة-${tag}`,
          primaryNode: node.id,
          ...(await publishable(payload)),
          _status: 'published',
        },
        overrideAccess: true,
      })
      await payload.update({
        collection: 'articles',
        id: article.id,
        data: { archived: true },
        overrideAccess: true,
      })
      for (const path of [
        `/مقالة/مؤرشفة-${tag}`,
        `/a/${article.code}`,
        `/a/${article.code}/v/${article.versionNumber ?? '1.0'}`,
      ]) {
        const response = await page.goto(encodeURI(path))
        expect(response?.status()).toBe(404)
        await expect(page.locator('h1')).toHaveText(article.titleAr)
        await expect(page).toHaveTitle(
          `${article.titleAr} — مقالة مؤرشفة — موسوعة مُواكب عربي العلمية`,
        )
        await expect(page.locator('.mk-withdrawn__strip')).toContainText('مقالة مؤرشفة')
        await expect(page.locator('.mk-withdrawn__strip')).toContainText(article.code!)
        await expect(page.getByRole('link', { name: node.nameAr })).toBeVisible()
        await expect(page.locator('main').getByRole('combobox')).toHaveValue(article.titleAr)
      }
      await expectNoA11yViolations(page)
    } finally {
      await payload.delete({
        collection: 'redirects',
        where: { from: { equals: from } },
        overrideAccess: true,
      })
      await payload.delete({
        collection: 'articles',
        where: { titleAr: { like: tag } },
        overrideAccess: true,
      })
      await cleanupTree(payload, { tag, codes: issued })
    }
  })
})
