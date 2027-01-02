import { test, expect, type Locator, Page } from '@playwright/test'
import { getPayload, type RequiredDataFromCollectionSlug } from 'payload'
import sharp from 'sharp'

import { nextCode as nextDossierCode } from '../../src/lib/articleCode.js'
import config from '../../src/payload.config.js'
import { openDetails } from '../helpers/articleForm'
import { login } from '../helpers/login'
import { cleanupTree, codeMaker } from '../helpers/tree'
import { seedTestUser, cleanupTestUser, testUser } from '../helpers/seedUser'
import { publishable } from '../helpers/checklist'
import { expectNoA11yViolations } from '../helpers/a11y'

/**
 * Saves an inline block's drawer. A click that lands while the drawer's form is still syncing
 * with the server is dropped (seen on slower CI runners), so press Save until it closes.
 */
async function saveDrawer(drawer: Locator) {
  await expect(async () => {
    if (await drawer.isVisible()) await drawer.getByRole('button', { name: /^حفظ/ }).click()
    await expect(drawer).toBeHidden({ timeout: 2_000 })
  }).toPass({ timeout: 15_000 })
}

const relationIdOf = (v: unknown) => (v && typeof v === 'object' ? (v as { id: number }).id : v)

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

  test('the authenticator code reads from left to right, its focus on the next box', async ({
    browser,
  }, testInfo) => {
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      locale: 'ar',
    })
    const visitor = await context.newPage()
    await visitor.goto('/admin/login')
    await visitor.fill('#field-email', testUser.email)
    await visitor.fill('#field-password', testUser.password)
    await visitor.click('button[type="submit"]')
    await visitor.waitForURL(/\/admin\/verify-totp/)
    const boxes = visitor.locator('form input:not([name="token"])')
    await expect(boxes).toHaveCount(6)
    // Typing before the form is hydrated is lost.
    await expect(async () => {
      await boxes.first().fill('')
      await boxes.first().press('1')
      await expect(boxes.nth(1)).toBeFocused({ timeout: 1_000 })
    }).toPass({ timeout: 15_000 })
    await expect(boxes.first()).toHaveValue('1')
    const lefts = await boxes.evaluateAll((all) => all.map((b) => b.getBoundingClientRect().left))
    expect(lefts).toEqual([...lefts].sort((a, b) => a - b))
    // payload-totp's own ring, which landed outside the boxes, stays hidden.
    await expect(
      visitor.locator('form:has(> input[name="token"]) > div > div').first(),
    ).toBeHidden()
    await context.close()
  })

  test('can navigate to dashboard', async () => {
    await page.goto('/admin')
    await expect(page).toHaveURL(/\/admin$/)
    const dashboardArtifact = page.locator('span[title="لوحة التّحكّم"]').first()
    await expect(dashboardArtifact).toBeVisible()
  })

  test('the dashboard tells the Super Admin what the launch content still lacks', async ({}, testInfo) => {
    await page.goto('/admin')
    const launch = page.getByRole('region', { name: 'جاهزية المحتوى للإطلاق' })
    await expect(launch.getByRole('row')).toHaveCount(9)
    await expect(launch.getByRole('row', { name: /الإطار النظري/ })).toContainText('مستوفى')
    await expect(launch.getByRole('link', { name: /الإطار النظري/ })).toHaveAttribute(
      'href',
      '/admin/globals/theoretical-framework',
    )
    await launch.screenshot({ path: testInfo.outputPath('launch-gate.png') })
    await expectNoA11yViolations(page, { include: '[aria-labelledby="mk-widget-launch"]' })
  })

  test('the menu stays open on a laptop, in areas, and shows where you are', async () => {
    await page.goto('/admin')
    const menu = page.getByRole('navigation', { name: 'أقسام لوحة التحرير' })
    await expect(menu.getByRole('link', { name: 'الرئيسية' })).toBeInViewport()
    await menu.getByRole('link', { name: 'شجرة التصنيف' }).click()
    await expect(page).toHaveURL(/\/admin\/collections\/classification-nodes/)
    await expect(menu.getByRole('link', { name: 'مداخل الشجرة' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await menu.getByRole('link', { name: 'إصدارات الشجرة' }).click()
    await expect(page).toHaveURL(/\/admin\/collections\/tree-releases/)
    await expect(menu.getByRole('link', { name: 'مداخل الشجرة' })).toBeVisible()
    await expect(menu.getByRole('link', { name: 'المفاهيم' })).toBeHidden()
    await expectNoA11yViolations(page, { include: '.mk-nav' })
  })

  test('on a laptop the menu stays as it was left, closed or open', async () => {
    const menu = page.locator('.mk-nav')
    const toggle = page.locator('.nav-toggler:visible').first()
    for (const open of [false, true]) {
      const saved = page.waitForResponse(
        (r) => r.url().includes('/payload-preferences/nav') && r.request().method() === 'POST',
      )
      await toggle.click()
      await saved
      await page.reload()
      // Long enough for the menu to be put back after the page is ready.
      await page.waitForTimeout(1_000)
      await expect(menu).toHaveClass(open ? /nav--nav-open/ : /^(?!.*nav--nav-open)/)
    }
  })

  test('an unpublished article is not called published, and keeps its title on a phone', async () => {
    const payload = await getPayload({ config })
    const tag = `e2e-stage-${Date.now()}`
    const { next: nextCode, issued } = codeMaker()
    const node = await payload.create({
      collection: 'classification-nodes',
      data: {
        code: nextCode(),
        nameAr: `حقل ${tag}`,
        nameEn: `Field ${tag}`,
        level: 'L1',
        status: 'approved',
      } as RequiredDataFromCollectionSlug<'classification-nodes'>,
      overrideAccess: true,
    })
    const article = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مقالة ${tag}`,
        primaryNode: node.id,
        ...(await publishable(payload)),
        _status: 'published',
      } as unknown as RequiredDataFromCollectionSlug<'articles'>,
      overrideAccess: true,
    })
    const viewport = page.viewportSize()!
    try {
      await payload.update({
        collection: 'articles',
        id: article.id,
        data: { summary: 'تعديل لم يُنشر' },
        draft: true,
        overrideAccess: true,
      })
      await page.setViewportSize({ width: 375, height: 800 })
      await page.goto('/admin')
      const row = page.locator('.mk-latest li', { hasText: article.titleAr })
      await expect(row).toContainText('وفيها تعديلات لم تُنشر')
      expect((await row.getByRole('link').boundingBox())!.width).toBeGreaterThan(200)

      await payload.update({
        collection: 'articles',
        id: article.id,
        data: { _status: 'draft' },
        overrideAccess: true,
      })
      await page.goto('/admin')
      await expect(row).toContainText('أُلغي نشرها')
      await page.setViewportSize(viewport)
      await page.goto('/admin/collections/articles')
      await expect(page.locator('tbody tr', { hasText: article.titleAr })).toContainText(
        'أُلغي نشرها',
      )
    } finally {
      await page.setViewportSize(viewport)
      await payload.delete({ collection: 'articles', id: article.id, overrideAccess: true })
      await cleanupTree(payload, { tag, codes: issued })
    }
  })

  test('the dashboard opens with what waits, and its own parts pass the accessibility checks', async () => {
    await page.goto('/admin')
    await expect(page.getByRole('heading', { level: 1, name: 'ما ينتظرك اليوم' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'مقالة جديدة' })).toHaveAttribute(
      'href',
      '/admin/collections/articles/create',
    )
    await expectNoA11yViolations(page, { include: '.mk-today' })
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

    await page.locator('#field-type .rs__control').click()
    await page.getByRole('option', { name: 'مقالة في دورية علمية' }).click()
    await expect(page.locator('input[name="issue"]')).toBeVisible()
    await expect(page.locator('input[name="containerTitle"]')).toBeVisible()
    await expect(page.locator('input[name="publisher"]')).toHaveCount(0)
  })

  test('a pasted BibTeX entry fills the reference form, and the saved entry is in APA', async () => {
    const title = `On the Origin of Species ${Date.now()}`
    await page.goto('/admin/collections/references/create')
    const importer = page.locator('.mk-ref-import')
    await importer
      .locator('textarea')
      .fill(
        `@book{darwin, author={Darwin, Charles}, title={${title}}, publisher={John Murray}, address={London}, year={1859}}`,
      )
    await importer.getByRole('button', { name: 'استيراد' }).click()
    await expect(importer.getByRole('status')).toContainText('مُلئت الحقول')
    await expect(page.locator('#field-title')).toHaveValue(title)
    await expect(page.locator('input[name="publisher"]')).toHaveValue('John Murray')
    await expect(page.locator('input[name="contributors.0.family"]')).toHaveValue('Darwin')

    await page.getByText('الأولى: أبحاث محكّمة', { exact: false }).click()
    await page.getByRole('button', { name: /^حفظ/ }).first().click()
    await expect(page).toHaveURL(/\/admin\/collections\/references\/\d+/, { timeout: 15_000 })
    await expect(page.locator('#field-apa')).toHaveValue(
      `Darwin, C. (1859). ${title}. John Murray.`,
    )
    const id = page.url().match(/references\/(\d+)/)![1]
    expect((await page.request.delete(`/api/references/${id}`)).ok()).toBe(true)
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
    await openDetails(page)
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

  test('article body editor: encyclopedia toolbar, and a Word paste becomes a clean list', async () => {
    await page.goto('/admin/collections/articles/create')
    const body = page.locator('.field-type.rich-text-lexical').first()
    const editable = body.locator('[contenteditable="true"]')
    await expect(editable).toBeVisible()
    await expect(body).toContainText('اضغط / لإدراج')
    // Fixed toolbar: no alignment control (typography is the site's).
    const toolbar = body.locator('.fixed-toolbar')
    await expect(toolbar).toBeVisible()
    await expect(toolbar.locator('.toolbar-popup__dropdown-align')).toHaveCount(0)

    await editable.click()
    // What Word puts on the clipboard for a two-item bulleted list, a spacer and a footnote anchor.
    const word = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><body><!--StartFragment-->
      <h1 dir=RTL style='text-align:right'>مقدمة</h1>
      <p class=MsoListParagraphCxSpFirst dir=RTL style='margin-right:36pt;text-indent:-18pt;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span></span><![endif]><span lang=AR-SA>البند الأول</span></p>
      <p class=MsoListParagraphCxSpLast dir=RTL style='margin-right:36pt;text-indent:-18pt;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span></span><![endif]><span lang=AR-SA>البند الثاني</span></p>
      <p class=MsoNormal><o:p>&nbsp;</o:p></p>
      <p class=MsoNormal align=right style='text-align:right'><span lang=AR-SA>نص<a href="#_ftn1">[1]</a></span></p>
      <!--EndFragment--></body></html>`
    await editable.evaluate((el, html) => {
      const data = new DataTransfer()
      data.setData('text/html', html)
      data.setData('text/plain', 'مقدمة البند الأول البند الثاني نص[1]')
      el.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      )
    }, word)

    await expect(editable.locator('h2')).toHaveText('مقدمة')
    await expect(editable.locator('ul > li')).toHaveText(['البند الأول', 'البند الثاني'])
    await expect(editable).not.toContainText('·')
    await expect(editable.locator('a')).toHaveCount(0)
    await expect(editable.locator('[style*="text-align"]')).toHaveCount(0)
    await expect(editable.locator('p', { hasText: 'نص[1]' })).toHaveCount(1)

    // Discard: the paste autosaved a draft.
    await expect(page).toHaveURL(/\/admin\/collections\/articles\/\d+/, { timeout: 15_000 })
    const id = page.url().match(/articles\/(\d+)/)![1]
    expect((await page.request.delete(`/api/articles/${id}`)).ok()).toBe(true)
  })

  test('footnotes are inserted inline and numbered by their position', async () => {
    await page.goto('/admin/collections/articles/create')
    const body = page.locator('.field-type.rich-text-lexical').first()
    const editable = body.locator('[contenteditable="true"]').first()
    await editable.click()

    const addNote = async (text: string) => {
      // The toolbar's insert menu, where editors find it.
      await body.getByRole('button', { name: 'inlineBlocks dropdown' }).click()
      await page.locator('.toolbar-popup__dropdown-items span.text', { hasText: 'هامش' }).click()
      const drawer = page.locator('.drawer__content').last()
      await drawer.locator('[contenteditable="true"]').click()
      await page.keyboard.type(text)
      await saveDrawer(drawer)
    }

    await page.keyboard.type('جملة أولى')
    await addNote('الشرح الثاني')
    // A note added earlier in the text takes number 1 and pushes the other to 2.
    await editable.getByText('جملة أولى').click()
    await page.keyboard.press('Home')
    await page.keyboard.type('بداية')
    await addNote('الشرح الأول')

    const chips = body.locator('.mk-footnote')
    await expect(chips).toHaveCount(2)
    await expect(chips.nth(0)).toContainText('1')
    await expect(chips.nth(0)).toContainText('الشرح الأول')
    await expect(chips.nth(1)).toContainText('2')
    await expect(chips.nth(1)).toContainText('الشرح الثاني')

    await expect(page).toHaveURL(/\/admin\/collections\/articles\/\d+/, { timeout: 15_000 })
    const id = page.url().match(/articles\/(\d+)/)![1]
    expect((await page.request.delete(`/api/articles/${id}`)).ok()).toBe(true)
  })

  test('citations show the author–date form worked out from the reference', async () => {
    const title = `كتاب للاستشهاد ${Date.now()}`
    const created = await page.request.post('/api/references', {
      data: {
        type: 'book',
        tier: '1',
        title,
        year: 1984,
        contributors: [{ role: 'author', kind: 'person', family: 'الجابري' }],
      },
    })
    expect(created.ok()).toBe(true)
    const reference = (await created.json()).doc as { id: number }

    await page.goto('/admin/collections/articles/create')
    const body = page.locator('.field-type.rich-text-lexical').first()
    const editable = body.locator('[contenteditable="true"]').first()
    await editable.click()
    await page.keyboard.type('يرى الباحث')

    await body.getByRole('button', { name: 'inlineBlocks dropdown' }).click()
    await page.locator('.toolbar-popup__dropdown-items span.text', { hasText: 'استشهاد' }).click()
    const drawer = page.locator('.drawer__content').last()
    await drawer.locator('.rs__control').first().click()
    await page.keyboard.type('للاستشهاد')
    await page.locator('.rs__option', { hasText: title }).click()
    await drawer.locator('input[name$="locator"]').fill('25-27')
    await saveDrawer(drawer)

    await expect(body.locator('.mk-citation')).toHaveText('(الجابري، 1984، ص 25–27)')

    await expect(page).toHaveURL(/\/admin\/collections\/articles\/\d+/, { timeout: 15_000 })
    const id = page.url().match(/articles\/(\d+)/)![1]
    expect((await page.request.delete(`/api/articles/${id}`)).ok()).toBe(true)
    expect((await page.request.delete(`/api/references/${reference.id}`)).ok()).toBe(true)
  })

  test('figures preview the image with its number, caption and credit', async () => {
    const alt = `صورة شكل ${Date.now()}`
    const png = await sharp({
      create: { width: 48, height: 32, channels: 3, background: '#2b5d7a' },
    })
      .png()
      .toBuffer()
    const uploaded = await page.request.post('/api/media', {
      multipart: {
        file: { name: 'figure-e2e.png', mimeType: 'image/png', buffer: png },
        _payload: JSON.stringify({ alt, credit: 'ناسا', license: 'publicDomain' }),
      },
    })
    expect(uploaded.ok()).toBe(true)
    const media = (await uploaded.json()).doc as { id: number }

    await page.goto('/admin/collections/articles/create')
    const body = page.locator('.field-type.rich-text-lexical').first()
    const editable = body.locator('[contenteditable="true"]').first()
    await editable.click()
    await page.keyboard.type('مقدمة')
    await page.keyboard.press('Enter')

    await body.getByRole('button', { name: 'blocks dropdown', exact: true }).click()
    await page.locator('.toolbar-popup__dropdown-items span.text', { hasText: /^شكل$/ }).click()
    // A new figure shows its empty preview, with its fields right below it.
    const figure = body.locator('.mk-figure')
    await expect(figure.locator('.mk-figure__empty')).toHaveText('لم تُختر صورة بعد')
    await figure.getByRole('button', { name: 'اختر من القائمة' }).click()
    const list = page.locator('.drawer__content').last()
    await list.locator('tr', { hasText: alt }).locator('a, button').first().click()
    await expect(list).toBeHidden()
    await figure.locator('.mk-figure__fields [contenteditable="true"]').first().click()
    await page.keyboard.type('مخطط الخلية')

    await expect(figure.locator('.mk-figure__number')).toHaveText('الشكل 1')
    await expect(figure.locator('.mk-figure__caption')).toContainText('مخطط الخلية')
    await expect(figure.locator('.mk-figure__credit')).toHaveText('ناسا · ملكية عامة')
    await expect(figure.locator('.mk-figure__frame img')).toHaveAttribute('alt', alt)

    await expect(page).toHaveURL(/\/admin\/collections\/articles\/\d+/, { timeout: 15_000 })
    const id = page.url().match(/articles\/(\d+)/)![1]
    expect((await page.request.delete(`/api/articles/${id}`)).ok()).toBe(true)
    expect((await page.request.delete(`/api/media/${media.id}`)).ok()).toBe(true)
  })

  test('tables start as a grid with a header row and show their number and title', async () => {
    await page.goto('/admin/collections/articles/create')
    const body = page.locator('.field-type.rich-text-lexical').first()
    await body.locator('[contenteditable="true"]').first().click()
    await page.keyboard.type('مقدمة')
    await page.keyboard.press('Enter')

    await body.getByRole('button', { name: 'blocks dropdown', exact: true }).click()
    await page.locator('.toolbar-popup__dropdown-items span.text', { hasText: /^جدول$/ }).click()
    const table = body.locator('.mk-table')
    await expect(table.locator('.mk-table__number')).toHaveText('الجدول 1')
    await expect(table.locator('.mk-table__title')).toHaveText('بلا عنوان')
    // A new table: one header row and two body rows of three columns.
    const grid = table.locator('.mk-table__fields table').first()
    await expect(grid.locator('tr')).toHaveCount(3)
    await expect(grid.locator('th')).toHaveCount(3)
    await expect(grid.locator('td')).toHaveCount(6)

    await table.locator('.mk-table__fields input[type="text"]').first().fill('توزيع العناصر')
    await expect(table.locator('.mk-table__title')).toHaveText('توزيع العناصر')
    await grid.locator('th').first().click()
    await page.keyboard.type('العنصر')
    await expect(grid.locator('th').first()).toHaveText('العنصر')

    await expect(page).toHaveURL(/\/admin\/collections\/articles\/\d+/, { timeout: 15_000 })
    const id = page.url().match(/articles\/(\d+)/)![1]
    expect((await page.request.delete(`/api/articles/${id}`)).ok()).toBe(true)
  })

  test('formulas render as they are typed, inline and as equations', async () => {
    await page.goto('/admin/collections/articles/create')
    const body = page.locator('.field-type.rich-text-lexical').first()
    const editable = body.locator('[contenteditable="true"]').first()
    await editable.click()
    await page.keyboard.type('صيغة الماء ')

    // Inline chemistry: the drawer previews the formula live, the chip shows it rendered.
    await body.getByRole('button', { name: 'inlineBlocks dropdown' }).click()
    await page
      .locator('.toolbar-popup__dropdown-items span.text', { hasText: /^صيغة كيميائية$/ })
      .click()
    const drawer = page.locator('.drawer__content').last()
    await drawer.locator('.mk-formula-source input').fill('H2O')
    await expect(drawer.locator('.mk-formula-preview .katex')).toBeVisible()
    await saveDrawer(drawer)
    await expect(body.locator('.mk-formula-chip .katex')).toBeVisible()

    // An equation on its own line: math by default, switched to chemistry, errors in Arabic.
    await editable.click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await body.getByRole('button', { name: 'blocks dropdown', exact: true }).click()
    await page.locator('.toolbar-popup__dropdown-items span.text', { hasText: /^معادلة$/ }).click()
    const equation = body.locator('.mk-equation')
    await expect(equation.locator('.mk-equation__label')).toHaveText('معادلة رياضية')
    const source = equation.locator('.mk-formula-source textarea')
    await source.fill('\\frac{1}{')
    await expect(equation.locator('.mk-formula-preview__error')).toContainText('تعذّرت قراءة الصيغة')
    await source.fill('\\frac{a}{b} = c')
    await expect(equation.locator('.mk-formula-preview .katex-display')).toBeVisible()
    await equation.getByText('كيميائية (mhchem)').click()
    await expect(equation.locator('.mk-equation__label')).toHaveText('معادلة كيميائية')
    await source.fill('CH4 + 2O2 -> CO2 + 2H2O')
    await expect(equation.locator('.mk-formula-preview .katex-display')).toBeVisible()

    await expect(page).toHaveURL(/\/admin\/collections\/articles\/\d+/, { timeout: 15_000 })
    const id = page.url().match(/articles\/(\d+)/)![1]
    expect((await page.request.delete(`/api/articles/${id}`)).ok()).toBe(true)
  })

  test("an infobox lists its template's properties and checks their values", async () => {
    const stamp = Date.now()
    const created = await page.request.post('/api/infobox-templates', {
      data: {
        name: `قالب للتجربة ${stamp}`,
        fields: [
          { key: 'scientificName', label: 'الاسم العلمي', kind: 'text', required: true },
          { key: 'mesh', label: 'معرّف MeSH', kind: 'authority', authority: 'mesh' },
        ],
      },
    })
    expect(created.ok()).toBe(true)
    const template = (await created.json()).doc as { id: number }
    const drafted = await page.request.post('/api/articles?draft=true', {
      data: { titleAr: `مقالة ببطاقة ${stamp}`, infoboxTemplate: template.id },
    })
    expect(drafted.ok()).toBe(true)
    const article = (await drafted.json()).doc as { id: number }

    await page.goto(`/admin/collections/articles/${article.id}`)
    // One click adds a row per property, labelled and keyed by the template.
    await page.getByRole('button', { name: 'إضافة خصائص القالب' }).click()
    await expect(page.getByText('كل خصائص القالب مضافة.')).toBeVisible()
    const rows = page.locator('#field-infobox .array-field__row')
    await expect(rows).toHaveCount(2)
    await expect(rows.nth(0)).toContainText('الاسم العلمي')
    await expect(rows.nth(1)).toContainText('معرّف MeSH')
    await expect(rows.nth(1)).toContainText('المعرّف في MeSH وحده')

    await page.locator('#field-infobox__0__value').fill('Homo sapiens')
    await page.locator('#field-infobox__1__value').fill('d009369')
    // Autosave sends the draft; the server stores the identifier normalized.
    await expect
      .poll(
        async () => {
          const res = await page.request.get(`/api/articles/${article.id}?draft=true&depth=0`)
          return ((await res.json()).infobox ?? []).map((r: { value: string }) => r.value)
        },
        { timeout: 15_000 },
      )
      .toEqual(['Homo sapiens', 'D009369'])

    // The template's own page: each row labelled with its kind, the authority only on identifiers.
    await page.goto(`/admin/collections/infobox-templates/${template.id}`)
    const templateRows = page.locator('#field-fields .array-field__row')
    await expect(templateRows.nth(0)).toContainText('الاسم العلمي · نص قصير · مطلوبة للنشر')
    await expect(templateRows.nth(1)).toContainText('معرّف MeSH · معرّف في ملف استنادي')
    await expect(page.locator('#field-fields__0__authority')).toHaveCount(0)
    await expect(page.locator('#field-fields__1__authority')).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('infobox-template.png'), fullPage: true })

    expect((await page.request.delete(`/api/articles/${article.id}`)).ok()).toBe(true)
    expect((await page.request.delete(`/api/infobox-templates/${template.id}`)).ok()).toBe(true)
  })

  test('callouts, videos and authority identifiers preview as they are filled in', async () => {
    await page.goto('/admin/collections/articles/create')
    const body = page.locator('.field-type.rich-text-lexical').first()
    const editable = body.locator('[contenteditable="true"]').first()
    await editable.click()
    await page.keyboard.type('السرطان ')

    // Authority identifier: the chip reads "MeSH: D009369" and links to the record.
    await body.getByRole('button', { name: 'inlineBlocks dropdown' }).click()
    await page
      .locator('.toolbar-popup__dropdown-items span.text', { hasText: /^معرّف مرجعي$/ })
      .click()
    const drawer = page.locator('.drawer__content').last()
    await drawer.locator('.mk-formula-source input').fill('d009369')
    await saveDrawer(drawer)
    const chip = body.locator('a.mk-authority')
    await expect(chip).toHaveText('MeSH: D009369')
    await expect(chip).toHaveAttribute('href', 'https://meshb.nlm.nih.gov/record/ui?ui=D009369')

    // Callout: its kind names the box and tints it.
    const newBlock = async (name: string) => {
      await editable.click()
      await page.keyboard.press('End')
      await page.keyboard.press('Enter')
      await body.getByRole('button', { name: 'blocks dropdown', exact: true }).click()
      await page
        .locator('.toolbar-popup__dropdown-items span.text', { hasText: new RegExp(`^${name}$`) })
        .click()
    }
    await newBlock('إطار')
    const callout = body.locator('.mk-callout').first()
    await expect(callout.locator('.mk-callout__kind')).toHaveText('ملاحظة')
    await callout.getByText('تعريف', { exact: true }).click()
    await expect(callout.locator('.mk-callout__kind')).toHaveText('تعريف')
    await expect(callout).toHaveClass(/mk-callout--definition/)

    // Video: an address we don't embed is named as such; a YouTube one plays without cookies.
    await newBlock('فيديو')
    const video = body.locator('.mk-video').first()
    const url = video.locator('.mk-ltr-source input')
    await url.fill('https://example.com/watch?v=dQw4w9WgXcQ')
    await expect(video.locator('.mk-video__error')).toBeVisible()
    await url.fill('https://youtu.be/dQw4w9WgXcQ?t=30')
    await expect(video.locator('iframe')).toHaveAttribute(
      'src',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=30',
    )
    await expect(video.locator('.mk-video__provider')).toHaveText('YouTube')

    await expect(page).toHaveURL(/\/admin\/collections\/articles\/\d+/, { timeout: 15_000 })
    const id = page.url().match(/articles\/(\d+)/)![1]
    expect((await page.request.delete(`/api/articles/${id}`)).ok()).toBe(true)
  })

  test('reviewers edit and submit an article in scope; their editor reviews and approves it', async ({
    browser,
  }, testInfo) => {
    const payload = await getPayload({ config })
    const stamp = Date.now()
    const { next: nextCode, issued } = codeMaker()
    const tag = `e2e-reviewer-${stamp}`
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
    const editorLogin = {
      email: `e2e-editor-${stamp}@example.test`,
      password: testUser.password,
      totpSecret: testUser.totpSecret,
    }
    const editor = await payload.create({
      collection: 'users',
      data: { ...editorLogin, role: 'editor', scopeNodes: [node.id] },
      overrideAccess: true,
    })
    const reviewer = {
      email: `e2e-reviewer-${stamp}@example.test`,
      password: testUser.password,
      totpSecret: testUser.totpSecret,
    }
    const reviewerDoc = await payload.create({
      collection: 'users',
      data: { ...reviewer, role: 'reviewer', supervisor: editor.id },
      overrideAccess: true,
    })
    const article = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مقالة للمراجع ${stamp}`,
        primaryNode: node.id,
        ...(await publishable(payload)),
        _status: 'published',
      },
      overrideAccess: true,
    })
    const publish = (p: Page) => p.getByRole('button', { name: 'نشر التّغييرات' })
    try {
      // The Super Admin is offered Publish on this article…
      await page.goto(`/admin/collections/articles/${article.id}`)
      await expect(publish(page)).toBeVisible()

      // …the reviewer edits it, autosaved as a draft, with no Publish or Delete.
      const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL })
      const reviewerPage = await context.newPage()
      await login({ page: reviewerPage, user: reviewer })
      await reviewerPage.goto(`/admin/collections/articles/${article.id}`)
      await expect(reviewerPage.locator('#field-summary')).toBeEditable()
      await expect(publish(reviewerPage)).toHaveCount(0)
      await reviewerPage.locator('#field-summary').fill('اقتراح المراجع')
      await expect
        .poll(
          async () =>
            (
              await payload.findByID({
                collection: 'articles',
                id: article.id,
                draft: true,
                overrideAccess: true,
              })
            ).summary,
          { timeout: 15_000 },
        )
        .toBe('اقتراح المراجع')
      const live = await payload.findByID({
        collection: 'articles',
        id: article.id,
        overrideAccess: true,
      })
      expect(live.summary).toBe('موجز المقالة.')

      // …submits the draft to their supervising editor from the sidebar (P2-11)…
      const panel = reviewerPage.locator('.mk-revision-submit')
      await panel.getByRole('textbox').fill('صحّحت الموجز')
      await panel.getByRole('button', { name: 'تقديم للمراجعة' }).click()
      await expect(panel.getByRole('status')).toContainText('بانتظار مراجعة المحرر')
      const { docs: requests } = await payload.find({
        collection: 'revision-requests',
        where: { article: { equals: article.id } },
        overrideAccess: true,
      })
      expect(requests).toHaveLength(1)
      expect(requests[0].note).toBe('صحّحت الموجز')
      expect(relationIdOf(requests[0].assignedEditor)).toBe(editor.id)

      await reviewerPage.locator('.doc-controls__popup button, .popup-button').first().click()
      await expect(reviewerPage.getByRole('button', { name: 'حذف' })).toHaveCount(0)
      await context.close()

      // …and the editor finds it on the dashboard, compares, and approves (P2-12, P2-13).
      const editorContext = await browser.newContext({ baseURL: testInfo.project.use.baseURL })
      const editorPage = await editorContext.newPage()
      await login({ page: editorPage, user: editorLogin })
      await editorPage.goto('/admin')
      const today = editorPage.getByRole('region', { name: 'ما ينتظرك اليوم' })
      await expect(today.getByRole('listitem')).toHaveCount(1)
      await today.getByRole('link', { name: article.titleAr }).click()
      await editorPage.waitForURL(`**/admin/collections/revision-requests/${requests[0].id}`)
      const review = editorPage.locator('.mk-review')
      await expect(review.getByRole('heading', { level: 2 })).toHaveText(article.titleAr)
      await expect(review.getByText('صحّحت الموجز')).toBeVisible()
      await expect(review.getByRole('link', { name: 'عرض الفروق جنبًا إلى جنب' })).toHaveAttribute(
        'href',
        `/admin/collections/articles/${article.id}/versions/${requests[0].version}` +
          `?versionFrom=${requests[0].baseVersion}`,
      )
      // Asking for changes needs a comment first.
      await expect(review.getByRole('button', { name: 'طلب تعديلات' })).toBeDisabled()
      await review.getByRole('button', { name: 'اعتماد ونشر' }).click()
      await review.getByRole('button', { name: 'تأكيد النشر' }).click()
      await expect(review.locator('.mk-review__status')).toHaveText('معتمد ومنشور')
      await expect(review.getByText('الطلب مغلق.')).toBeVisible()
      expect(
        (await payload.findByID({ collection: 'articles', id: article.id, overrideAccess: true }))
          .summary,
      ).toBe('اقتراح المراجع')
      await editorPage.goto('/admin')
      await expect(
        editorPage
          .getByRole('region', { name: 'ما ينتظرك اليوم' })
          .getByText('لا شيء ينتظرك الآن.'),
      ).toBeVisible()
      await expect(editorPage.locator('.mk-revision-badge')).toHaveCount(0)
      await editorContext.close()
    } finally {
      await payload.delete({ collection: 'articles', id: article.id, overrideAccess: true })
      await payload.delete({ collection: 'users', id: reviewerDoc.id, overrideAccess: true })
      await payload.delete({ collection: 'users', id: editor.id, overrideAccess: true })
      await cleanupTree(payload, { tag, codes: issued })
    }
  })

  test('an editor invites a reviewer from the users list; without email the Super Admin has the link', async ({
    browser,
  }, testInfo) => {
    const payload = await getPayload({ config })
    const stamp = Date.now()
    const editor = {
      email: `e2e-inviter-${stamp}@example.test`,
      password: testUser.password,
      totpSecret: testUser.totpSecret,
    }
    const editorDoc = await payload.create({
      collection: 'users',
      data: { ...editor, role: 'editor' },
      overrideAccess: true,
    })
    const invitee = `e2e-invitee-${stamp}@example.test`
    const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL })
    try {
      const editorPage = await context.newPage()
      await login({ page: editorPage, user: editor })
      await editorPage.goto('/admin/collections/users')
      // Editors have no create form with a password; they invite.
      await expect(editorPage.locator('a[href$="/collections/users/create"]')).toHaveCount(0)
      await editorPage.getByRole('button', { name: 'دعوة حساب جديد' }).click()
      await editorPage.locator('#field-invite-name').fill('مراجع الاختبار')
      await editorPage.locator('#field-invite-email').fill(invitee)
      await editorPage.screenshot({ path: testInfo.outputPath('invite-form.png'), fullPage: true })
      await editorPage.getByRole('button', { name: 'إرسال الدعوة' }).click()
      await expect(editorPage.getByText(invitee)).toBeVisible()

      const { docs } = await payload.find({
        collection: 'users',
        where: { email: { equals: invitee } },
        overrideAccess: true,
      })
      expect(docs[0]?.role).toBe('reviewer')
      expect(docs[0]?.supervisor).toMatchObject({ id: editorDoc.id })

      await editorPage.goto(`/admin/collections/users/${docs[0]!.id}`)
      const resend = editorPage.getByRole('button', { name: 'إعادة إرسال الدعوة' })
      await expect(resend).toBeVisible()
      await editorPage.screenshot({
        path: testInfo.outputPath('invite-resend.png'),
        fullPage: true,
      })
      await resend.click()
      // No email provider here: the editor is sent to the Super Admin, and shown no link.
      await expect(editorPage.getByText('اطلب من المدير العام رابط الدعوة')).toBeVisible()
      await expect(editorPage.locator('.mk-invite-link')).toHaveCount(0)

      await page.goto(`/admin/collections/users/${docs[0]!.id}`)
      await page.getByRole('button', { name: 'إعادة إرسال الدعوة' }).click()
      await expect(page.getByLabel('رابط اختيار كلمة المرور')).toHaveValue(/\/admin\/reset\/\w+$/)
      await page.screenshot({ path: testInfo.outputPath('invite-link.png'), fullPage: true })
      // The audit log and the site pages are Super Admin's alone: not even in an editor's menu.
      for (const href of ['/collections/audit-log', '/collections/team-members', '/globals/home']) {
        await expect(editorPage.locator(`a[href$="${href}"]`)).toHaveCount(0)
      }

      // Super Admin sees both invites in the log, and can open the account from an entry.
      await page.goto('/admin/collections/audit-log')
      const rows = page.locator('.table tbody tr').filter({ hasText: invitee })
      await expect(rows.filter({ hasText: 'إصدار دعوة' })).toHaveCount(2)
      await expect(rows.filter({ hasText: 'إنشاء' })).toHaveCount(1)
      await page.screenshot({ path: testInfo.outputPath('audit-list.png'), fullPage: true })
      await rows.filter({ hasText: 'إنشاء' }).locator('a').first().click()
      const open = page.getByRole('link', { name: 'فتح العنصر' })
      await expect(open).toBeVisible()
      await page.screenshot({ path: testInfo.outputPath('audit-entry.png'), fullPage: true })
      await open.click()
      await expect(page).toHaveURL(new RegExp(`/collections/users/${docs[0]!.id}$`))
    } finally {
      await context.close()
      await payload.delete({
        collection: 'users',
        where: { email: { in: [invitee, editor.email] } },
        overrideAccess: true,
      })
    }
  })

  test('a node proposal is screened, decided and carried out from its panel', async ({}, testInfo) => {
    const payload = await getPayload({ config })
    const { next: nextCode, issued } = codeMaker()
    const tag = `e2e-proposal-${Date.now()}`
    const node = (data: Record<string, unknown>) =>
      payload.create({
        collection: 'classification-nodes',
        data: {
          code: nextCode(),
          status: 'approved',
          ...data,
        } as RequiredDataFromCollectionSlug<'classification-nodes'>,
        overrideAccess: true,
      })
    try {
      const domain = await node({ nameAr: `مجال ${tag}`, nameEn: `Domain ${tag}`, level: 'L1' })
      const field = await node({
        nameAr: `حقل ${tag}`,
        nameEn: `Field ${tag}`,
        level: 'L2',
        parent: domain.id,
        parentRelationType: 'genusSpecies',
      })
      const discipline = await node({
        nameAr: `علم ${tag}`,
        nameEn: `Discipline ${tag}`,
        level: 'L3',
        parent: field.id,
        parentRelationType: 'genusSpecies',
      })
      const editor = await payload.create({
        collection: 'users',
        data: {
          email: `${tag}-editor@example.test`,
          password: testUser.password,
          role: 'editor',
          scopeNodes: [domain.id],
        },
        overrideAccess: true,
      })
      const code = nextCode()
      const proposal = await payload.create({
        collection: 'node-proposals',
        data: {
          kind: 'create',
          nameAr: `فرع مقترح ${tag}`,
          nameEn: `Proposed branch ${tag}`,
          level: 'L4',
          definition: 'تعريف علمي محرَّر.',
          scope: 'ما يغطيه الفرع.',
          proposedCode: code,
          parent: discipline.id,
          parentRelationType: 'genusSpecies',
          sources: [{ citation: 'مصدر تصنيفي مرجعي' }],
          justification: 'لا يتسع له فرع قائم.',
          expectedMaterial: 'مقالتان في الملف الأول.',
        } as RequiredDataFromCollectionSlug<'node-proposals'>,
        user: { ...editor, _strategy: 'totp' },
        overrideAccess: false,
      })

      await page.goto(`/admin/collections/node-proposals/${proposal.id}`)
      const panel = page.locator('section.mk-proposal')
      await expect(
        page.getByRole('heading', { name: new RegExp(`^الطلب ${proposal.id}:`) }).first(),
      ).toBeVisible()
      await expect(panel.getByRole('heading', { name: 'مسار الطلب' })).toBeVisible()
      const status = panel.locator('.mk-review__status')
      await expect(status).toHaveText('بانتظار الفحص')
      await expect(panel.locator('[aria-current="step"]')).toContainText('فحص الاكتمال')
      await expect(panel.getByText('طفيف', { exact: true })).toBeVisible()
      await page.screenshot({ path: testInfo.outputPath('proposal-submitted.png'), fullPage: true })

      // Step 2, then step 4 with the reasons (confirmed), then step 5.
      await panel.getByRole('button', { name: 'اجتاز الفحص' }).click()
      await expect(status).toHaveText('بانتظار القرار')
      await panel.getByRole('textbox', { name: 'أسباب القرار' }).fill('يسد فجوة في العلم.')
      await panel.getByRole('button', { name: 'اعتماد الطلب' }).click()
      await panel.getByRole('button', { name: 'تأكيد: اعتماد الطلب' }).click()
      await expect(status).toHaveText('معتمد، بانتظار التنفيذ')
      await panel.getByRole('button', { name: 'تنفيذ في الشجرة' }).click()
      await panel.getByRole('button', { name: 'تأكيد: تنفيذ في الشجرة' }).click()
      await expect(status).toHaveText('نُفّذ')
      await expect(
        panel.getByRole('link', { name: new RegExp(`فتح المدخل الناتج: ${code}`) }),
      ).toBeVisible()
      await expect(panel.getByText('يسد فجوة في العلم.')).toBeVisible()
      await page.screenshot({
        path: testInfo.outputPath('proposal-implemented.png'),
        fullPage: true,
      })

      const { docs } = await payload.find({
        collection: 'classification-nodes',
        where: { code: { equals: code } },
        depth: 0,
        overrideAccess: true,
      })
      expect(docs[0]).toMatchObject({ level: 'L4', parent: discipline.id, status: 'approved' })
    } finally {
      await cleanupTree(payload, { tag, codes: issued })
    }
  })

  test('the live preview shows the draft and follows autosave; others are sent to sign in', async ({
    browser,
  }, testInfo) => {
    // The first visit compiles the preview route under `next dev`.
    test.setTimeout(120_000)
    const payload = await getPayload({ config })
    const stamp = Date.now()
    const { next: nextCode, issued } = codeMaker()
    const tag = `e2e-preview-${stamp}`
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
    const text = (value: string) => ({ type: 'text', text: value, format: 0, version: 1 })
    const body = {
      root: {
        type: 'root',
        direction: 'rtl',
        format: '',
        indent: 0,
        version: 1,
        children: [
          {
            type: 'heading',
            tag: 'h2',
            direction: 'rtl',
            format: '',
            indent: 0,
            version: 1,
            children: [text('النشأة')],
          },
          {
            type: 'paragraph',
            direction: 'rtl',
            format: '',
            indent: 0,
            version: 1,
            textFormat: 0,
            children: [text('فقرة أولى من نص المقالة.')],
          },
        ],
      },
    }
    const article = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مقالة للمعاينة ${stamp}`,
        primaryNode: node.id,
        ...(await publishable(payload)),
        summary: 'الموجز المنشور',
        body,
        _status: 'published',
      } as RequiredDataFromCollectionSlug<'articles'>,
      overrideAccess: true,
    })
    try {
      await payload.update({
        collection: 'articles',
        id: article.id,
        data: { summary: 'موجز المسودة' },
        draft: true,
        overrideAccess: true,
      })

      // The pane beside the form shows the draft, not the live version…
      await page.goto(`/admin/collections/articles/${article.id}`)
      await page.locator('#live-preview-toggler').click()
      const frame = page.frameLocator('#live-preview-iframe')
      await expect(frame.locator('.mk-preview-strip')).toContainText('تعديلات غير منشورة', {
        timeout: 30_000,
      })
      await expect(frame.locator('.mk-summary > p')).toHaveText('موجز المسودة')
      await expect(frame.locator('.mk-body h2')).toHaveText('النشأة')

      // …and follows the form as it autosaves.
      await page.locator('#field-summary').fill('موجز بعد التعديل')
      await expect(frame.locator('.mk-summary > p')).toHaveText('موجز بعد التعديل', {
        timeout: 20_000,
      })
      await page.screenshot({ path: testInfo.outputPath('live-preview.png'), fullPage: false })

      // Opened on its own it is the same page, never cached for others.
      const response = await page.goto(`/preview/articles/${article.id}`)
      expect(response?.headers()['cache-control']).toMatch(/no-store|private/)
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
      await page.screenshot({ path: testInfo.outputPath('preview.png'), fullPage: true })

      // A visitor without a staff session is sent to sign in, and sees nothing of the draft.
      const anonymous = await browser.newContext({ baseURL: testInfo.project.use.baseURL })
      const visitor = await anonymous.newPage()
      await visitor.goto(`/preview/articles/${article.id}`)
      await expect(visitor).toHaveURL(/\/admin\/login/)
      await expect(visitor.getByText('موجز بعد التعديل')).toHaveCount(0)
      await anonymous.close()
    } finally {
      await payload.delete({ collection: 'articles', id: article.id, overrideAccess: true })
      await cleanupTree(payload, { tag, codes: issued })
    }
  })

  test('a new article takes its level’s minimum sections as its outline', async ({}, testInfo) => {
    const payload = await getPayload({ config })
    const stamp = Date.now()
    const { next: nextCode, issued } = codeMaker()
    const tag = `e2e-levels-${stamp}`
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
    const article = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مقالة بمستوى ${tag}`,
        primaryNode: node.id,
        ...(await publishable(payload)),
      } as never,
      draft: true,
      overrideAccess: true,
    })
    try {
      await page.goto(`/admin/collections/articles/${article.id}`)
      const insert = page.getByRole('button', { name: 'إدراج الأقسام الدنيا للمستوى' })
      await expect(insert).toBeVisible()
      await insert.click()
      const body = page.locator('.field-type.rich-text-lexical').first()
      await expect(body.locator('h2')).toHaveText([
        'تعريف',
        'وصف الظاهرة أو الأداة أو المشكلة',
        'العلاقة بالمفاهيم الأخرى',
      ])
      // The body is no longer empty: the offer is gone.
      await expect(insert).toHaveCount(0)
      await page.screenshot({ path: testInfo.outputPath('level-template.png'), fullPage: true })
    } finally {
      await payload.delete({ collection: 'articles', id: article.id, overrideAccess: true })
      await cleanupTree(payload, { tag, codes: issued })
    }
  })

  test('the review tab records reviews; the sidebar shows the stage and the declared review', async ({}, testInfo) => {
    const payload = await getPayload({ config })
    const stamp = Date.now()
    const { next: nextCode, issued } = codeMaker()
    const tag = `e2e-review-${stamp}`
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
    const article = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مقالة مراجَعة ${tag}`,
        primaryNode: node.id,
        ...(await publishable(payload)),
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    try {
      await page.goto(`/admin/collections/articles/${article.id}`)
      await openDetails(page)
      await expect(page.locator('#field-reviewLevel')).toContainText('مراجعة تحريرية داخلية')
      await expect(page.locator('#field-stage')).toContainText('منشورة')
      await page.getByText('المراجعة العلمية', { exact: true }).click()
      await expect(page.locator('#field-reviews__1__reviewerName')).toHaveValue('مراجع داخلي')
      await page.screenshot({ path: testInfo.outputPath('review-tab.png'), fullPage: true })
    } finally {
      await payload.delete({ collection: 'articles', id: article.id, overrideAccess: true })
      await cleanupTree(payload, { tag, codes: issued })
    }
  })

  test('the checklist tab shows the sixteen items, what the server found, and takes the signature', async ({}, testInfo) => {
    const payload = await getPayload({ config })
    const stamp = Date.now()
    const { next: nextCode, issued } = codeMaker()
    const tag = `e2e-checklist-${stamp}`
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
    const ready = await publishable(payload)
    const article = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مقالة قائمة الجودة ${tag}`,
        primaryNode: node.id,
        ...ready,
        summary: '',
        checklist: { ...ready.checklist, signed: false },
      } as never,
      draft: true,
      overrideAccess: true,
    })
    try {
      await page.goto(`/admin/collections/articles/${article.id}`)
      await page.getByText('قائمة الجودة', { exact: true }).click()
      const items = page.locator('.mk-checklist__items > li')
      await expect(items).toHaveCount(16)
      // The server's finding: no summary yet.
      await expect(items.nth(13)).toContainText('غير مستوفى')
      await expect(items.nth(13)).toContainText('الموجز')
      await expect(items.nth(2)).toContainText('أقرّ به المحرر')
      await expect(items.nth(15)).toContainText('لم تُوقَّع بعد')
      // The fields under the list are drawn once they are near the screen.
      await items.nth(15).evaluate((el) => el.scrollIntoView({ block: 'start' }))

      await page.getByLabel('أُقرّ، بصفتي المحرر العلمي، باستيفاء بنود القائمة').check()
      // Autosaved as a draft; the server stamps the signature.
      await expect(items.nth(15)).toContainText('وُقِّعت في', { timeout: 15_000 })
      await expect
        .poll(
          async () =>
            (
              await payload.findByID({
                collection: 'articles',
                id: article.id,
                draft: true,
                overrideAccess: true,
              })
            ).checklist?.signed,
          { timeout: 15_000 },
        )
        .toBe(true)
      await page
        .locator('.mk-checklist')
        .screenshot({ path: testInfo.outputPath('checklist-tab.png') })
    } finally {
      await payload.delete({ collection: 'articles', id: article.id, overrideAccess: true })
      await cleanupTree(payload, { tag, codes: issued })
    }
  })

  test('relations: an article lists its upper article, which shows the link from its end', async ({}, testInfo) => {
    const payload = await getPayload({ config })
    const stamp = Date.now()
    const { next: nextCode, issued } = codeMaker()
    const tag = `e2e-relations-${stamp}`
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
    const ready = await publishable(payload)
    const make = (title: string, extra: object = {}) =>
      payload.create({
        collection: 'articles',
        data: { titleAr: `${title} ${tag}`, primaryNode: node.id, ...ready, ...extra } as never,
        draft: true,
        overrideAccess: true,
      })
    const upper = await make('المقالة الأعم')
    // Published under the shared upper article, and naming `upper` as broader too.
    const lower = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `المقالة الأخص ${tag}`,
        primaryNode: node.id,
        ...ready,
        relations: [...ready.relations, { article: upper.id, type: 'broader' }],
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    try {
      await page.goto(`/admin/collections/articles/${lower.id}`)
      await page.getByText('التصنيف', { exact: true }).click()
      const own = page.locator('#field-relations')
      await expect(own).toContainText('المقالة الأعم')
      await expect(own).toContainText('أعلى (أعمّ)')

      // From the upper article's end, the link reads downward and is changed from the other.
      await page.goto(`/admin/collections/articles/${upper.id}`)
      await page.getByText('التصنيف', { exact: true }).click()
      const incoming = page.locator('.mk-incoming')
      await expect(incoming).toContainText('أدنى (أخصّ)')
      await expect(incoming.getByRole('link', { name: /المقالة الأخص/ })).toBeVisible()
      await incoming.screenshot({ path: testInfo.outputPath('incoming-relations.png') })
    } finally {
      await payload.delete({
        collection: 'articles',
        where: { titleAr: { like: tag } },
        overrideAccess: true,
      })
      await cleanupTree(payload, { tag, codes: issued })
    }
  })

  test('the credits tab takes the disclosures, showing each statement only when it is needed', async ({}, testInfo) => {
    const payload = await getPayload({ config })
    const stamp = Date.now()
    const { next: nextCode, issued } = codeMaker()
    const tag = `e2e-credits-${stamp}`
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
    const ready = await publishable(payload)
    const article = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مقالة الإفصاح ${tag}`,
        primaryNode: node.id,
        ...ready,
        disclosures: {},
      } as never,
      draft: true,
      overrideAccess: true,
    })
    try {
      await page.goto(`/admin/collections/articles/${article.id}`)
      await page.getByText('قائمة الجودة', { exact: true }).click()
      const disclosures = page.locator('.mk-checklist__items > li').nth(10)
      await expect(disclosures).toContainText('جواب سؤال تضارب المصالح')

      await page.getByText('الإسهام والإفصاح', { exact: true }).click()
      await expect(page.locator('#field-disclosures__coiStatement')).toHaveCount(0)
      await page.getByText('يوجد تضارب مصالح مُفصَح عنه').click()
      await page.locator('#field-disclosures__coiStatement').fill('تلقى المؤلف منحة بحثية.')
      await page.getByText('استعمال جوهري في المحتوى (يُعلن في الصفحة)').click()
      await page.locator('#field-disclosures__aiTools').fill('نموذج لغوي')
      await page.locator('#field-disclosures__aiPurpose').fill('صياغة أولى')
      await page
        .locator('#field-disclosures__aiStatement')
        .fill('استُعمل نموذج لغوي في صياغة أولى راجعها المؤلفون.')
      await page.screenshot({ path: testInfo.outputPath('credits-tab.png'), fullPage: true })

      // Autosaved as a draft; the checklist then finds item 11 met.
      await expect
        .poll(
          async () =>
            (
              await payload.findByID({
                collection: 'articles',
                id: article.id,
                draft: true,
                overrideAccess: true,
              })
            ).disclosures?.aiStatement,
          { timeout: 15_000 },
        )
        .toBe('استُعمل نموذج لغوي في صياغة أولى راجعها المؤلفون.')
      await page.getByText('قائمة الجودة', { exact: true }).click()
      await expect(disclosures).toHaveAttribute('data-state', 'met', { timeout: 15_000 })
    } finally {
      await payload.delete({ collection: 'articles', id: article.id, overrideAccess: true })
      await cleanupTree(payload, { tag, codes: issued })
    }
  })

  test('a review report takes the appendix B form and the conflict-of-interest declaration', async ({}, testInfo) => {
    const payload = await getPayload({ config })
    const { next: nextCode, issued } = codeMaker()
    const tag = `e2e-reports-${Date.now()}`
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
    const ready = await publishable(payload)
    const article = await payload.create({
      collection: 'articles',
      data: { titleAr: `مقالة التحكيم ${tag}`, primaryNode: node.id, ...ready } as never,
      draft: true,
      overrideAccess: true,
    })
    const choose = async (field: string, option: string) => {
      await page.locator(`#field-${field}`).click()
      await page.getByRole('option', { name: option, exact: true }).click()
    }
    try {
      await page.goto('/admin/collections/review-reports/create')
      await page.locator('#field-article .rs__control').click()
      await page.keyboard.type(tag)
      await page.getByRole('option', { name: new RegExp(tag) }).click()
      await page.getByText('محكّم خارجي', { exact: true }).click()
      await page.locator('#field-reviewerName').fill('د. محكّمة خارجية')
      for (const q of ['financial', 'relations', 'other']) {
        await page.locator(`#field-coi__${q}`).getByText('لا', { exact: true }).click()
      }
      await expect(page.locator('#field-coi__relationsDetails')).toHaveCount(0)
      await page.locator('#field-coi__relations').getByText('نعم', { exact: true }).click()
      await page.locator('#field-coi__relationsDetails').fill('زمالة سابقة مع أحد المؤلفين.')
      await page.locator('#field-coi__attested').check()
      for (const c of ['accuracy', 'sourcing', 'coverage', 'terminology']) {
        await choose(`ratings__${c}__rating`, 'جيد')
        await page.locator(`#field-ratings__${c}__reason`).fill('سليم في مجمله.')
      }
      await page.locator('#field-notes').fill('ملاحظات تفصيلية.')
      await choose('recommendation', 'قبول بتعديلات')
      await page.locator('#field-recommendationReason').fill('تحتاج إلى توضيح المصطلحات.')
      await page.screenshot({ path: testInfo.outputPath('review-report.png'), fullPage: true })
      await page.getByRole('button', { name: /^حفظ/ }).click()

      await expect
        .poll(
          async () =>
            (
              await payload.find({
                collection: 'review-reports',
                where: { article: { equals: article.id } },
                overrideAccess: true,
              })
            ).docs[0]?.reviewerName,
          { timeout: 15_000 },
        )
        .toBe('د. محكّمة خارجية')
      const [saved] = (
        await payload.find({
          collection: 'review-reports',
          where: { article: { equals: article.id } },
          overrideAccess: true,
        })
      ).docs
      expect(saved!.conflict).toBe(true)
      expect(saved!.title).not.toContain('محكّمة')
    } finally {
      await payload.delete({
        collection: 'review-reports',
        where: { article: { equals: article.id } },
        overrideAccess: true,
      })
      await payload.delete({ collection: 'articles', id: article.id, overrideAccess: true })
      await cleanupTree(payload, { tag, codes: issued })
    }
  })

  test('each published version stays readable at its own address, with later corrections', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(120_000)
    const payload = await getPayload({ config })
    const stamp = Date.now()
    const { next: nextCode, issued } = codeMaker()
    const tag = `e2e-versions-${stamp}`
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
    const article = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مقالة بإصدارات ${tag}`,
        primaryNode: node.id,
        ...(await publishable(payload)),
        summary: 'موجز الإصدار الأول.',
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    try {
      await payload.update({
        collection: 'articles',
        id: article.id,
        data: {
          summary: 'موجز الإصدار الثاني.',
          correction: { kind: 'substantial', reason: 'تبيّن أن التاريخ المذكور للاكتشاف خطأ.' },
          checklist: { signed: true },
          _status: 'published',
        } as never,
        overrideAccess: true,
      })
      // A visitor, with no session.
      const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL })
      const visitor = await context.newPage()
      for (const colorScheme of ['light', 'dark'] as const) {
        await visitor.emulateMedia({ colorScheme })
        const response = await visitor.goto(`/a/${article.code}/v/1.0`)
        expect(response?.status()).toBe(200)
        await expect(visitor.locator('.mk-version__strip')).toContainText('إصدار سابق')
        await expect(visitor.locator('.mk-summary > p')).toHaveText('موجز الإصدار الأول.')
        await expect(visitor.locator('.mk-version__notices li')).toContainText(
          'تبيّن أن التاريخ المذكور للاكتشاف خطأ.',
        )
        await expect(visitor.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
        await expectNoA11yViolations(visitor)
        await visitor.screenshot({
          path: testInfo.outputPath(`version-1.0-${colorScheme}.png`),
          fullPage: true,
        })
      }
      await visitor.getByRole('link', { name: /اقرأ الإصدار الحالي/ }).click()
      await expect(visitor).toHaveURL(new RegExp(`/a/${article.code}/v/2\\.0$`))
      await expect(visitor.locator('.mk-version__strip')).toContainText('الإصدار الحالي')
      await expect(visitor.locator('.mk-version__notices')).toHaveCount(0)
      expect((await visitor.goto(`/a/${article.code}/v/9.0`))?.status()).toBe(404)
      await visitor.setViewportSize({ width: 390, height: 844 })
      await visitor.goto(`/a/${article.code}/v/1.0`)
      await visitor.screenshot({ path: testInfo.outputPath('version-mobile.png'), fullPage: true })
      await context.close()
    } finally {
      await payload.delete({ collection: 'articles', id: article.id, overrideAccess: true })
      await cleanupTree(payload, { tag, codes: issued })
    }
  })

  test('a withdrawn article’s address shows the withdrawal notice, not its text', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(120_000)
    const payload = await getPayload({ config })
    const stamp = Date.now()
    const { next: nextCode, issued } = codeMaker()
    const tag = `e2e-withdrawn-${stamp}`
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
    const editor = await payload.create({
      collection: 'users',
      data: { email: `${tag}@example.test`, password: 'e2e-Local-Only-Pass-1!', role: 'editor' },
      overrideAccess: true,
    })
    const article = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مقالة مسحوبة ${tag}`,
        primaryNode: node.id,
        ...(await publishable(payload)),
        summary: 'نص لا ينبغي أن يظهر.',
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    try {
      // The Super Admin's form.
      await page.goto('/admin/collections/article-withdrawals/create')
      await expect(page.locator('#field-reason')).toBeVisible()
      await expect(page.locator('#field-scientificEditor')).toBeVisible()
      await page.screenshot({ path: testInfo.outputPath('withdrawal-form.png'), fullPage: true })

      await payload.create({
        collection: 'article-withdrawals',
        data: {
          article: article.id,
          reason: 'ثبت اختلاق بيانات في المصدر الرئيس الذي بُنيت عليه المقالة.',
          scientificEditor: editor.id,
          internalNote: 'ملاحظة داخلية لا تظهر.',
        },
        overrideAccess: true,
      })
      const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL })
      const visitor = await context.newPage()
      for (const colorScheme of ['light', 'dark'] as const) {
        await visitor.emulateMedia({ colorScheme })
        const response = await visitor.goto(`/a/${article.code}/v/1.0`)
        expect(response?.status()).toBe(200)
        await expect(visitor.locator('h1')).toHaveText(`مقالة مسحوبة ${tag}`)
        await expect(visitor.locator('.mk-withdrawn__reason')).toContainText('ثبت اختلاق بيانات')
        await expect(visitor.getByText('نص لا ينبغي أن يظهر.')).toHaveCount(0)
        await expect(visitor.getByText('ملاحظة داخلية لا تظهر.')).toHaveCount(0)
        await expectNoA11yViolations(visitor)
        await visitor.screenshot({
          path: testInfo.outputPath(`withdrawn-${colorScheme}.png`),
          fullPage: true,
        })
      }
      // The code link leads to the article's own address, which shows the notice too (P3-05).
      expect((await visitor.goto(`/a/${article.code}`))?.status()).toBe(200)
      expect(decodeURI(new URL(visitor.url()).pathname)).toBe(`/مقالة/${article.slug}`)
      await expect(visitor.locator('.mk-withdrawn__reason')).toContainText('ثبت اختلاق بيانات')
      await expect(visitor.getByText('نص لا ينبغي أن يظهر.')).toHaveCount(0)
      await context.close()
    } finally {
      for (const collection of ['editorial-decisions', 'article-withdrawals'] as const) {
        await payload.db.deleteMany({ collection, where: { article: { equals: article.id } } })
      }
      await payload.delete({ collection: 'articles', id: article.id, overrideAccess: true })
      await payload.delete({ collection: 'users', id: editor.id, overrideAccess: true })
      await cleanupTree(payload, { tag, codes: issued })
    }
  })

  test('an article’s page: trail, byline cards, meta strip, cite and share; its code and old slug lead to it', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(120_000)
    const payload = await getPayload({ config })
    const stamp = Date.now()
    const { next: nextCode, issued } = codeMaker()
    const tag = `e2e-apage-${stamp}`
    const domain = await payload.create({
      collection: 'classification-nodes',
      data: {
        code: nextCode(),
        nameAr: `مجال ${tag}`,
        nameEn: `Domain ${tag}`,
        level: 'L1',
        status: 'approved',
      } as RequiredDataFromCollectionSlug<'classification-nodes'>,
      overrideAccess: true,
    })
    const field = await payload.create({
      collection: 'classification-nodes',
      data: {
        code: nextCode(),
        nameAr: `حقل ${tag}`,
        nameEn: `Field ${tag}`,
        level: 'L2',
        parent: domain.id,
        parentRelationType: 'genusSpecies',
        status: 'approved',
      } as RequiredDataFromCollectionSlug<'classification-nodes'>,
      overrideAccess: true,
    })
    const author = await payload.create({
      collection: 'authors',
      data: {
        nameAr: `مؤلفة ${tag}`,
        nameEn: 'Huda Example',
        title: 'أستاذة مشاركة في الفيزياء',
        affiliation: 'جامعة مثال',
        bio: 'تبحث في فيزياء المواد المكثفة وتدرّسها منذ عشرين عامًا.',
        orcid: '0000-0009-9990-0020',
      } as RequiredDataFromCollectionSlug<'authors'>,
      overrideAccess: true,
    })
    const ready = await publishable(payload)
    const article = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مقالة للصفحة ${tag}`,
        titleEn: 'An article page',
        primaryNode: field.id,
        ...ready,
        authors: [author.id, ...ready.authors],
        summary: 'موجز المقالة كما يقرؤه الزائر.',
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    const path = (slug: string) => `/مقالة/${slug}`
    try {
      const context = await browser.newContext({
        baseURL: testInfo.project.use.baseURL,
        permissions: ['clipboard-read', 'clipboard-write'],
      })
      const visitor = await context.newPage()

      // The short code link leads to the article's own address.
      await visitor.goto(`/a/${article.code}`)
      expect(decodeURI(new URL(visitor.url()).pathname)).toBe(path(article.slug!))

      const trail = visitor.getByRole('navigation', { name: 'موضع المقالة في التصنيف' })
      await expect(trail.getByRole('link')).toHaveText([
        'شجرة التصنيف',
        `مجال ${tag}`,
        `حقل ${tag}`,
      ])
      await expect(visitor.locator('h1')).toHaveText(`مقالة للصفحة ${tag}`)
      const meta = visitor.locator('.mk-meta')
      await expect(meta).toContainText(article.code!)
      await expect(meta).toContainText('نُشرت')
      await expect(meta.getByRole('link', { name: /الإصدار ١٫٠/ })).toHaveAttribute(
        'href',
        `/a/${article.code}/v/1.0`,
      )
      await expect(visitor.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        new RegExp(`${encodeURI(path(article.slug!))}$`),
      )

      // The author's card: by click (touch, keyboard), closed by Escape; by hover.
      const name = visitor.getByRole('button', { name: `مؤلفة ${tag}` })
      const card = visitor.getByRole('group', { name: `نبذة عن مؤلفة ${tag}` })
      await expect(card).toBeHidden()
      await visitor.screenshot({ path: testInfo.outputPath('article-head.png') })
      await name.click()
      await expect(card).toBeVisible()
      await expect(card).toContainText('أستاذة مشاركة في الفيزياء، جامعة مثال')
      await expect(card.getByRole('link', { name: '0000-0009-9990-0020' })).toHaveAttribute(
        'href',
        'https://orcid.org/0000-0009-9990-0020',
      )
      for (const colorScheme of ['light', 'dark'] as const) {
        // No colour transition between schemes: axe reads the settled colours.
        await visitor.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
        await expectNoA11yViolations(visitor)
        await visitor.screenshot({
          path: testInfo.outputPath(`article-${colorScheme}.png`),
          fullPage: true,
        })
      }
      await visitor.keyboard.press('Escape')
      await expect(card).toBeHidden()
      await expect(name).toBeFocused()
      // The pointer is still on the name from the click: away first, then back.
      await visitor.mouse.move(0, 0)
      await name.hover()
      await expect(card).toBeVisible()
      await visitor.mouse.move(0, 0)
      await expect(card).toBeHidden()

      // The action bar (P3-06): suggest is on with Turnstile's keys (the next test sends one).
      await expect(visitor.getByRole('button', { name: 'اقترح تعديلًا' })).toHaveCount(1)
      // Cite: this version at its fixed address, APA 7 first, the other formats as tabs.
      const cite = visitor.getByRole('button', { name: 'استشهد' })
      await cite.click()
      const leaf = visitor.getByRole('dialog', { name: 'الاستشهاد بهذه المقالة' })
      await expect(leaf).toBeVisible()
      const apa = leaf.getByRole('tab', { name: 'APA 7' })
      await expect(apa).toHaveAttribute('aria-selected', 'true')
      const panel = leaf.getByRole('tabpanel')
      await expect(panel).toContainText(`مقالة للصفحة ${tag}`)
      await expect(panel).toContainText(`مؤلفة ${tag}`)
      await expect(panel.getByRole('link')).toHaveAttribute(
        'href',
        new RegExp(`/a/${article.code}/v/1\\.0$`),
      )
      await expectNoA11yViolations(visitor)
      await visitor.screenshot({ path: testInfo.outputPath('article-cite.png') })
      // RTL: the next tab lies to the left.
      await apa.focus()
      await visitor.keyboard.press('ArrowLeft')
      await expect(leaf.getByRole('tab', { name: 'Chicago' })).toBeFocused()
      await expect(panel).toContainText(`«مقالة للصفحة ${tag}»`)
      await leaf.getByRole('tab', { name: 'BibTeX' }).click()
      await leaf.getByRole('button', { name: 'نسخ' }).click()
      await expect(leaf.getByRole('button', { name: 'تم النسخ' })).toBeVisible()
      expect(await visitor.evaluate(() => navigator.clipboard.readText())).toContain(
        `@misc{${article.code}-v1.0,`,
      )
      await visitor.keyboard.press('Escape')
      await expect(leaf).toBeHidden()
      await expect(cite).toBeFocused()

      // The author's page (P3-15), from the card: profile and articles.
      await name.click()
      await card.getByRole('link', { name: 'صفحة المؤلف' }).click()
      await expect(visitor).toHaveURL(new RegExp(`${encodeURI(`/المؤلفون/${author.slug}`)}$`))
      await expect(visitor.locator('h1')).toHaveText(`مؤلفة ${tag}`)
      await expect(visitor.getByText('أستاذة مشاركة في الفيزياء، جامعة مثال')).toBeVisible()
      await expect(visitor.getByRole('link', { name: '0000-0009-9990-0020' })).toHaveAttribute(
        'href',
        'https://orcid.org/0000-0009-9990-0020',
      )
      await expect(visitor.getByRole('region', { name: 'المقالات' }).getByRole('link')).toHaveText([
        `مقالة للصفحة ${tag}`,
      ])
      for (const colorScheme of ['light', 'dark'] as const) {
        await visitor.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
        await expectNoA11yViolations(visitor)
      }
      await visitor.screenshot({ path: testInfo.outputPath('author-page.png'), fullPage: true })
      // The authors' list is rebuilt every five minutes (ISR) under `next start`, so a new
      // author joins it later; who it lists is covered by tests/int/author-pages.int.spec.ts.

      // A new slug: the old address leads to the new one.
      const renamed = await payload.update({
        collection: 'articles',
        id: article.id,
        data: {
          slug: `${article.slug}-ب`,
          checklist: { signed: true },
          _status: 'published',
        } as never,
        overrideAccess: true,
      })
      await visitor.goto(encodeURI(path(article.slug!)))
      expect(decodeURI(new URL(visitor.url()).pathname)).toBe(path(renamed.slug!))
      expect((await visitor.goto(encodeURI(path(`لا-توجد-${stamp}`))))?.status()).toBe(404)

      await visitor.setViewportSize({ width: 360, height: 800 })
      await visitor.goto(encodeURI(path(renamed.slug!)))
      await name.click()
      await expect(card).toBeVisible()
      await visitor.screenshot({ path: testInfo.outputPath('article-mobile.png'), fullPage: true })
      await context.close()
    } finally {
      // The rename's redirect first: it points at the article.
      await payload.delete({
        collection: 'redirects',
        where: { toArticle: { equals: article.id } },
        overrideAccess: true,
      })
      await payload.delete({ collection: 'articles', id: article.id, overrideAccess: true })
      await payload.delete({ collection: 'authors', id: author.id, overrideAccess: true })
      await cleanupTree(payload, { tag, codes: issued })
    }
  })

  test('a reader reports an error from a selection; it reaches the scope’s editor and closes in the inbox', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(120_000)
    const payload = await getPayload({ config })
    const stamp = Date.now()
    const { next: nextCode, issued } = codeMaker()
    const tag = `e2e-feedback-${stamp}`
    const domain = await payload.create({
      collection: 'classification-nodes',
      data: {
        code: nextCode(),
        nameAr: `مجال ${tag}`,
        nameEn: `Domain ${tag}`,
        level: 'L1',
        status: 'approved',
      } as RequiredDataFromCollectionSlug<'classification-nodes'>,
      overrideAccess: true,
    })
    const editor = await payload.create({
      collection: 'users',
      data: {
        email: `${tag}-editor@example.test`,
        password: `e2e-Local-Only-${stamp}!`,
        role: 'editor',
        scopeNodes: [domain.id],
      },
      overrideAccess: true,
    })
    const sentence = 'بلغت درجة الحرارة مئة وخمسين درجة في التجربة الأولى.'
    const text = (t: string) => ({
      type: 'text',
      version: 1,
      text: t,
      format: 0,
      mode: 'normal',
      style: '',
      detail: 0,
    })
    const ready = await publishable(payload)
    const article = await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مقالة للملاحظات ${tag}`,
        primaryNode: domain.id,
        ...ready,
        body: {
          root: {
            type: 'root',
            version: 1,
            direction: 'rtl',
            format: '',
            indent: 0,
            children: [
              {
                type: 'paragraph',
                version: 1,
                direction: 'rtl',
                format: '',
                indent: 0,
                textFormat: 0,
                children: [text(sentence)],
              },
            ],
          },
        },
        _status: 'published',
      } as never,
      overrideAccess: true,
    })
    try {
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
      const visitor = await context.newPage()
      await visitor.goto(`/a/${article.code}`)

      // Selecting a passage offers the leaf beside it, with the passage quoted.
      await visitor
        .locator('.mk-article__text p')
        .first()
        .evaluate((p) => {
          const range = document.createRange()
          range.selectNodeContents(p)
          getSelection()!.removeAllRanges()
          getSelection()!.addRange(range)
        })
      const beside = visitor.locator('.mk-selection-suggest')
      await expect(beside).toBeVisible()
      await visitor.screenshot({ path: testInfo.outputPath('feedback-selection.png') })
      await beside.click()
      const leaf = visitor.getByRole('dialog', { name: 'ملاحظة على المقالة' })
      await expect(leaf).toBeVisible()
      await expect(leaf.locator('blockquote')).toHaveText(sentence)
      await expect(leaf.getByRole('radio', { name: 'اقتراح تعديل' })).toBeChecked()
      await expect(beside).toHaveCount(0)
      await visitor.screenshot({ path: testInfo.outputPath('feedback-leaf-open.png') })

      await leaf.getByRole('radio', { name: 'بلاغ عن خطأ' }).check()
      await leaf.getByLabel('الاسم').fill('قارئة')
      await leaf.getByLabel('البريد الإلكتروني').fill('reader@example.com')
      await leaf.getByLabel('الخطأ وصوابه').fill('الصواب مئة وعشرون درجة، كما في المصدر.')
      await expect(leaf.getByRole('group', { name: 'التحقق من الإرسال' })).toHaveText('تحقق')
      await expectNoA11yViolations(visitor)
      await visitor.screenshot({ path: testInfo.outputPath('feedback-leaf.png') })
      await leaf.getByRole('button', { name: 'أرسل البلاغ' }).click()
      // The message takes the focus its form had (P5-03).
      await expect(leaf.getByText('وصلت ملاحظتك. شكرًا لك.')).toBeFocused()

      const { docs } = await payload.find({
        collection: 'feedback',
        where: { articleCode: { equals: article.code } },
        depth: 0,
        overrideAccess: true,
      })
      expect(docs).toHaveLength(1)
      expect(docs[0]).toMatchObject({
        kind: 'correction',
        quote: sentence,
        message: 'الصواب مئة وعشرون درجة، كما في المصدر.',
        version: '1.0',
      })
      expect(docs[0].routedEditors).toEqual([editor.id])

      // The inbox (P4-02): the Super Admin closes it with an outcome and the reply.
      await page.goto(`/admin/collections/feedback/${docs[0].id}`)
      await expect(page.getByText('الصواب مئة وعشرون درجة، كما في المصدر.')).toBeVisible()
      await page.locator('#field-outcome .rs__control').click()
      await page.getByRole('option', { name: 'قُبلت', exact: true }).click()
      await page.locator('#field-reply').fill('صُحّحت الدرجة في الإصدار التالي. شكرًا لك.')
      await page.locator('#field-status .rs__control').click()
      await page.getByRole('option', { name: 'مغلقة', exact: true }).click()
      await page.getByRole('button', { name: /^حفظ/ }).first().click()
      await expect
        .poll(async () => {
          const f = await payload.findByID({
            collection: 'feedback',
            id: docs[0].id,
            depth: 0,
            overrideAccess: true,
          })
          return [f.status, f.outcome, f.reply]
        })
        .toEqual(['closed', 'accepted', 'صُحّحت الدرجة في الإصدار التالي. شكرًا لك.'])
      await page.screenshot({ path: testInfo.outputPath('feedback-inbox.png'), fullPage: true })

      // The disclosures' feedback line opens the leaf as an error report.
      await visitor.keyboard.press('Escape')
      await expect(leaf).toBeHidden()
      await visitor.getByRole('button', { name: 'أبلغ عن خطأ أو أرسل ملاحظة' }).click()
      await expect(leaf).toBeVisible()
      await expect(leaf.getByRole('radio', { name: 'بلاغ عن خطأ' })).toBeChecked()
      await visitor.keyboard.press('Escape')

      // On a phone the button stays inside the window.
      await visitor.setViewportSize({ width: 360, height: 800 })
      await visitor
        .locator('.mk-article__text p')
        .first()
        .evaluate((p) => {
          p.scrollIntoView({ block: 'center' })
          const range = document.createRange()
          range.selectNodeContents(p)
          getSelection()!.removeAllRanges()
          getSelection()!.addRange(range)
        })
      const box = (await beside.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(360)
      await visitor.screenshot({ path: testInfo.outputPath('feedback-mobile.png') })
      await context.close()
    } finally {
      await payload.delete({
        collection: 'feedback',
        where: { articleCode: { equals: article.code } },
        overrideAccess: true,
      })
      await payload.delete({ collection: 'articles', id: article.id, overrideAccess: true })
      await payload.delete({ collection: 'users', id: editor.id, overrideAccess: true })
      await cleanupTree(payload, { tag, codes: issued })
    }
  })

  test('the Super Admin works a contact message in its inbox: a note, then closed', async ({}, testInfo) => {
    const payload = await getPayload({ config })
    const subject = `رسالة تواصل ${Date.now()}`
    const message = await payload.create({
      collection: 'contact-messages',
      data: {
        recipient: 'office',
        name: 'قارئ',
        email: 'reader@example.com',
        subject,
        message: 'أين أجد منهجية التصنيف؟',
        receivedAt: new Date().toISOString(),
        status: 'new',
      },
      overrideAccess: true,
    })
    try {
      await page.goto('/admin/collections/contact-messages')
      await expect(page.getByRole('link', { name: subject })).toBeVisible()
      await page.goto(`/admin/collections/contact-messages/${message.id}`)
      await expect(page.getByText('أين أجد منهجية التصنيف؟')).toBeVisible()
      await page.getByRole('button', { name: 'أضف ملاحظة' }).click()
      await page.locator('#field-notes__0__text').fill('أُرسل إليه رابط صفحة السياسات.')
      await page.getByRole('button', { name: /^حفظ/ }).first().click()
      await expect
        .poll(async () => {
          const m = await payload.findByID({
            collection: 'contact-messages',
            id: message.id,
            depth: 0,
            overrideAccess: true,
          })
          return [m.status, m.notes?.length]
        })
        .toEqual(['inProgress', 1])
      await page.reload()
      await page.locator('#field-status .rs__control').click()
      await page.getByRole('option', { name: 'مغلقة', exact: true }).click()
      await page.getByRole('button', { name: /^حفظ/ }).first().click()
      await expect
        .poll(async () => {
          const m = await payload.findByID({
            collection: 'contact-messages',
            id: message.id,
            depth: 0,
            overrideAccess: true,
          })
          return [m.status, Boolean(m.closedAt)]
        })
        .toEqual(['closed', true])
      await page.screenshot({ path: testInfo.outputPath('contact-inbox.png'), fullPage: true })
    } finally {
      await payload.delete({
        collection: 'contact-messages',
        id: message.id,
        overrideAccess: true,
      })
    }
  })

  test('the decision log takes a policy exception and lists it, append-only', async ({}, testInfo) => {
    const payload = await getPayload({ config })
    const tag = `e2e-decision-${Date.now()}`
    await page.goto('/admin/collections/editorial-decisions/create')
    await page.locator('#field-kind .rs__control').click()
    await page.getByRole('option', { name: 'استثناء من السياسة', exact: true }).click()
    await expect(page.locator('#field-policy__clause')).toBeVisible()
    await expect(page.locator('#field-policy__approval')).toBeVisible()
    await expect(page.locator('#field-complaint__outcome')).toHaveCount(0)
    await page.screenshot({ path: testInfo.outputPath('decision-form.png'), fullPage: true })

    const { docs } = await payload.find({
      collection: 'users',
      where: { role: { equals: 'superAdmin' } },
      limit: 1,
      overrideAccess: true,
    })
    const entry = await payload.create({
      collection: 'editorial-decisions',
      data: {
        kind: 'policyException',
        summary: `نشر مادة الإطلاق ${tag}`,
        decision: 'تُنشر المادة بمراجعة تحريرية داخلية.',
        rationale: 'لا محكّم خارجي متاح قبل الإطلاق.',
        decidedBy: docs[0].id,
        policy: { clause: '6.2', approval: 'محضر القيادة' },
      },
      user: docs[0],
      overrideAccess: true,
    })
    try {
      await page.goto('/admin/collections/editorial-decisions')
      await expect(page.getByText(`نشر مادة الإطلاق ${tag}`)).toBeVisible()
      await page.goto(`/admin/collections/editorial-decisions/${entry.id}`)
      await expect(page.getByText('لا محكّم خارجي متاح قبل الإطلاق.')).toBeVisible()
      // Nothing to save or delete: the entry is final.
      await expect(page.getByRole('button', { name: 'حفظ' })).toHaveCount(0)
      await page.screenshot({ path: testInfo.outputPath('decision-entry.png'), fullPage: true })
    } finally {
      await payload.db.deleteMany({
        collection: 'editorial-decisions',
        where: { id: { equals: entry.id } },
      })
    }
  })

  test('a published concept has its page, terms and JSON-LD; a term code leads to it', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(120_000)
    const payload = await getPayload({ config })
    const tag = `e2e-term-${Date.now()}`
    const { next: nextCode, issued } = codeMaker()
    const { references } = await publishable(payload)
    const { docs } = await payload.find({
      collection: 'users',
      where: { role: { equals: 'superAdmin' } },
      limit: 1,
      overrideAccess: true,
    })
    const user = docs[0]
    const field = await payload.create({
      collection: 'classification-nodes',
      data: {
        code: nextCode(),
        nameAr: `مجال ${tag}`,
        nameEn: `Domain ${tag}`,
        level: 'L1',
        status: 'approved',
      } as RequiredDataFromCollectionSlug<'classification-nodes'>,
      overrideAccess: true,
    })
    const concept = await payload.create({
      collection: 'concepts',
      data: {
        nameAr: `خوارزمية ${tag}`,
        definition: 'سلسلة منتهية من الخطوات المحددة لحل مسألة.',
        definitionSource: references[0],
        field: field.id,
      } as RequiredDataFromCollectionSlug<'concepts'>,
      user,
      overrideAccess: true,
    })
    const term = (data: Record<string, unknown>) =>
      payload.create({
        collection: 'terms',
        data: {
          concept: concept.id,
          category: 'stable',
          status: 'verifying',
          sources: [references[1]],
          ...data,
        } as RequiredDataFromCollectionSlug<'terms'>,
        user,
        overrideAccess: true,
      })
    try {
      await term({ text: `خوارزمية ${tag}`, form: 'arabic', usage: 'preferred' })
      const original = await term({
        text: 'Algorithm',
        form: 'original',
        lang: 'en',
        usage: 'preferred',
      })
      await term({ text: `خوارزم ${tag}`, form: 'arabic', usage: 'proposed', status: 'proposed' })
      await payload.update({
        collection: 'concepts',
        id: concept.id,
        data: { status: 'active' },
        user,
        overrideAccess: true,
      })

      await page.goto(`/admin/collections/concepts/${concept.id}`)
      await expect(page.locator('#field-nameAr')).toHaveValue(`خوارزمية ${tag}`)
      await page.getByRole('button', { name: 'المصطلحات', exact: true }).click()
      await expect(page.getByText('Algorithm').first()).toBeVisible()
      await page.screenshot({ path: testInfo.outputPath('concept-admin.png'), fullPage: true })

      const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL })
      const visitor = await context.newPage()
      for (const colorScheme of ['light', 'dark'] as const) {
        await visitor.emulateMedia({ colorScheme })
        const response = await visitor.goto(`/t/${concept.code}`)
        expect(response?.status()).toBe(200)
        await expect(visitor.locator('h1')).toHaveText(`خوارزمية ${tag}`)
        await expect(visitor.locator('.mk-article__title-en')).toHaveText('Algorithm')
        await expect(visitor.locator('.mk-concept__definition')).toContainText('سلسلة منتهية')
        await expect(visitor.locator('.mk-concept__terms > li')).toHaveCount(3)
        await expect(visitor.getByText('مقابل مقترح، لا معيار معتمد.')).toBeVisible()
        const ld = JSON.parse(
          (await visitor.locator('script[type="application/ld+json"]').textContent()) ?? '{}',
        )
        expect(ld).toMatchObject({ '@type': 'DefinedTerm', termCode: concept.code })
        await expectNoA11yViolations(visitor)
        await visitor.screenshot({
          path: testInfo.outputPath(`concept-${colorScheme}.png`),
          fullPage: true,
        })
      }
      await visitor.goto(`/t/${original.code}`)
      await expect(visitor).toHaveURL(new RegExp(`/t/${concept.code}#${original.code}$`))
      await context.close()
    } finally {
      await payload.db.deleteMany({
        collection: 'concept-history',
        where: { concept: { equals: concept.id } },
      })
      await payload.db.deleteMany({
        collection: 'terms',
        where: { concept: { equals: concept.id } },
      })
      await payload.db.deleteMany({ collection: 'concepts', where: { id: { equals: concept.id } } })
      await cleanupTree(payload, { tag, codes: issued })
    }
  })

  test('a dossier in production has its public page: rationale, scope and exclusions only', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(120_000)
    const payload = await getPayload({ config })
    const tag = `e2e-dossier-${Date.now()}`
    // Reaching production takes assessments and two decisions (tests/int/dossiers.int.spec.ts).
    const dossier = await payload.db.create({
      collection: 'dossiers',
      data: {
        titleAr: `الحوسبة الكمية ${tag}`,
        titleEn: 'Quantum computing',
        rationale: 'موضوع يتسارع تطوره، والمحتوى العربي الرصين فيه نادر.',
        scope: 'أسس الحوسبة الكمية وخوارزمياتها وعتادها.',
        exclusions: 'التشفير ما بعد الكمي، وله ملف مستقل.',
        scientificMap: `خريطة داخلية ${tag}`,
        productionPlan: `خطة داخلية ${tag}`,
        selectionSummary: 'اختير لأهميته العلمية وحاجة القارئ العربي إليه.',
        selectedAt: '2026-12-01T09:00:00.000Z',
        status: 'inProduction',
        code: await nextDossierCode(payload, 'dossier'),
      },
    })
    try {
      await page.goto(`/admin/collections/dossiers/${dossier.id}`)
      await expect(page.locator('#field-titleAr')).toHaveValue(`الحوسبة الكمية ${tag}`)
      await page.getByRole('button', { name: 'خطة الإنتاج', exact: true }).click()
      await expect(page.locator('#field-productionPlan')).toHaveValue(`خطة داخلية ${tag}`)
      await page.screenshot({ path: testInfo.outputPath('dossier-admin.png'), fullPage: true })

      const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL })
      const visitor = await context.newPage()
      for (const colorScheme of ['light', 'dark'] as const) {
        await visitor.emulateMedia({ colorScheme })
        const response = await visitor.goto(`/d/${dossier.code}`)
        expect(response?.status()).toBe(200)
        await expect(visitor.locator('h1')).toHaveText(`الحوسبة الكمية ${tag}`)
        await expect(visitor.locator('#exclusions')).toHaveText('ما يستبعده')
        await expect(visitor.getByText('التشفير ما بعد الكمي')).toBeVisible()
        await expect(visitor.getByText('اختير لأهميته العلمية')).toBeVisible()
        // The team's working sections stay internal.
        await expect(visitor.getByText(`خطة داخلية ${tag}`)).toHaveCount(0)
        await expect(visitor.getByText(`خريطة داخلية ${tag}`)).toHaveCount(0)
        const ld = JSON.parse(
          (await visitor.locator('script[type="application/ld+json"]').textContent()) ?? '{}',
        )
        expect(ld).toMatchObject({ '@type': 'Collection', identifier: dossier.code })
        await expectNoA11yViolations(visitor)
        await visitor.screenshot({
          path: testInfo.outputPath(`dossier-${colorScheme}.png`),
          fullPage: true,
        })
      }
      await context.close()
    } finally {
      await payload.db.deleteMany({ collection: 'dossiers', where: { id: { equals: dossier.id } } })
    }
  })

  test('Super Admin edits the site pages, and the editorial policy publishes by version', async ({}, testInfo) => {
    await page.goto('/admin')
    await expect(page.getByText('صفحات الموقع').first()).toBeVisible()
    await page.goto('/admin/globals/editorial-policy')
    await expect(page.locator('#field-versionLabel')).toBeVisible()
    await expect(page.getByRole('button', { name: /^نشر/ })).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('policy.png'), fullPage: true })
    await page.goto('/admin/globals/site-settings')
    await expect(page.locator('#field-contactEmail')).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('settings.png'), fullPage: true })
  })
})
