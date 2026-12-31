import { expect, test, type Page } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { expectNoA11yViolations } from '../helpers/a11y'
import { login } from '../helpers/login'
import { wordFile } from '../helpers/wordFile'

/*
 * Importing existing content (P6-01): an editor brings in a Word file and sheets of authors and
 * references through the page in the admin, under its content policy, and what was saved is not
 * saved twice.
 */

const tag = `imp${Date.now()}`
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const user = {
  email: `${tag}@example.test`,
  password: 'e2e-Local-Only-Pass-1!',
  totpSecret: 'KRSXG5CTMVRXEZLUKN2XAZLSKNSWG4TF', // gitleaks:allow — fixture for a throwaway test account
}

test.describe('Content import', () => {
  test.describe.configure({ mode: 'serial' })
  test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'needs the local database')

  let page: Page
  const refused: string[] = []

  test.beforeAll(async ({ browser }, testInfo) => {
    const payload = await getPayload({ config })
    // The first account of an empty database becomes Super Admin; make sure this isn't it.
    const { totalDocs } = await payload.count({ collection: 'users', overrideAccess: true })
    if (!totalDocs) {
      await payload.create({
        collection: 'users',
        data: { email: `${tag}-first@example.test`, password: user.password, role: 'superAdmin' },
        overrideAccess: true,
      })
    }
    const { docs } = await payload.find({
      collection: 'classification-nodes',
      where: { level: { equals: 'L1' } },
      limit: 1,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'users',
      data: { ...user, role: 'editor', scopeNodes: docs.map((d) => d.id) },
      overrideAccess: true,
    })
    const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL })
    page = await context.newPage()
    page.on('console', (m) => {
      if (/content security policy/i.test(m.text())) refused.push(m.text())
    })
    await login({ page, user })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    const remove = (collection: 'articles' | 'authors' | 'references' | 'users', field: string) =>
      payload.delete({ collection, where: { [field]: { like: tag } }, overrideAccess: true })
    await remove('articles', 'titleAr')
    await remove('references', 'title')
    await remove('authors', 'nameAr')
    await remove('users', 'email')
  })

  const choose = (name: string, mimeType: string, buffer: Buffer) =>
    page.locator('input[type="file"]').setInputFiles({ name, mimeType, buffer })

  test('a Word file becomes a draft, once checked', async () => {
    // The menu starts closed at this width.
    const link = page.getByRole('link', { name: 'استيراد المحتوى' })
    await expect(async () => {
      await page.locator('#nav-toggler button').first().click()
      await expect(link).toBeInViewport({ timeout: 2_000 })
    }).toPass({ timeout: 15_000 })
    await link.click()
    await expect(page.getByRole('heading', { level: 1, name: 'استيراد المحتوى' })).toBeVisible()
    await expect(page).toHaveTitle(/استيراد المحتوى/)

    await choose('مقالة.docx', DOCX, await wordFile({ title: `البناء الضوئي ${tag}` }))
    const title = page.getByLabel('عنوان المقالة')
    await expect(title).toHaveValue(`البناء الضوئي ${tag}`)
    await expect(page.getByText('المعادلات لا تُنقل (عددها 1)')).toBeVisible()
    await expect(page.getByText('الصور لا تُنقل (عددها 1)')).toBeVisible()
    // Payload's own menu around the page keeps known failures (P5-03).
    await expectNoA11yViolations(page, { include: '.mk-import' })

    await page.getByRole('button', { name: 'احفظ مسودة' }).click()
    const open = page.getByRole('link', { name: 'افتح المقالة' })
    await expect(open).toBeVisible()
    const href = (await open.getAttribute('href'))!
    const res = await page.request.get(`/api/articles/${href.split('/').pop()}?draft=true&depth=0`)
    const article = await res.json()
    expect(article).toMatchObject({ _status: 'draft', titleAr: `البناء الضوئي ${tag}` })

    // The editor itself opens the body as imported.
    const [form] = await Promise.all([page.context().waitForEvent('page'), open.click()])
    await expect(form.getByText('مراحل العملية')).toBeVisible({ timeout: 20_000 })
    await expect(form.getByText('⟦معادلة: E=mc⟧')).toBeVisible()
    await form.close()
  })

  test('a title already in the encyclopedia is pointed out', async () => {
    await page.reload()
    await choose('مقالة.docx', DOCX, await wordFile({ title: `البناء الضوئي ${tag}` }))
    await expect(page.getByText('توجد مقالة بهذا العنوان:')).toBeVisible()
  })

  test('a sheet of authors is checked, saved, and not saved twice', async () => {
    const csv = Buffer.from(
      `الاسم بالعربية;معرّف ORCID\nسعاد ${tag};\nمنى ${tag};0000-0002-1825-0098\nهدى ${tag};\n`,
    )
    await page.getByRole('radio', { name: 'جدول مؤلفين' }).check()
    await choose('مؤلفون.csv', 'text/csv', csv)
    await expect(page.getByRole('cell', { name: 'معرّف ORCID غير صحيح' })).toBeVisible()
    for (const colorScheme of ['dark', 'light'] as const) {
      // Payload picks its theme as the page loads, which would lose the rows.
      await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme
      }, colorScheme)
      await expectNoA11yViolations(page, { include: '.mk-import' })
    }
    await page.getByRole('button', { name: 'استورد الصفوف الجاهزة (2)' }).click()
    await expect(page.getByText('انتهى الاستيراد: حُفظ 2.')).toBeVisible()

    await choose('مؤلفون.csv', 'text/csv', csv)
    await expect(page.getByRole('cell', { name: /موجود من قبل/ })).toHaveCount(2)
    await expect(page.getByText('لا صفوف جاهزة للاستيراد')).toBeVisible()
  })

  test('references take the tier chosen for the sheet, and the template downloads', async () => {
    await page.getByRole('radio', { name: 'جدول مراجع' }).check()
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'نزّل القالب' }).click(),
    ])
    expect(file.suggestedFilename()).toBe('قالب المراجع.xlsx')

    await choose(
      'مراجع.csv',
      'text/csv',
      Buffer.from(`النوع,العنوان,المؤلفون,السنة\nكتاب,كتاب ${tag},"زويل، أحمد",1999\n`),
    )
    await expect(page.getByRole('cell', { name: '«مرتبة المصدر» مطلوب.' })).toBeVisible()
    await page.getByLabel('مرتبة المصدر للصفوف').selectOption('1')
    await page.getByRole('button', { name: 'استورد الصفوف الجاهزة (1)' }).click()
    await expect(page.getByText('انتهى الاستيراد: حُفظ 1.')).toBeVisible()
    const res = await page.request.get(
      `/api/references?where[title][equals]=${encodeURIComponent(`كتاب ${tag}`)}`,
    )
    const { docs } = await res.json()
    expect(docs[0]).toMatchObject({ tier: '1', year: 1999, label: expect.stringContaining('زويل') })
  })

  test('nothing the page loads is refused by the content policy', () => {
    expect(refused).toEqual([])
  })

  test('signed out, the page leads to sign-in', async ({ browser, baseURL }) => {
    const visitor = await browser.newPage({ baseURL })
    await visitor.goto('/admin/import')
    await expect(visitor).toHaveURL(/\/admin\/login/)
    await visitor.close()
  })
})
