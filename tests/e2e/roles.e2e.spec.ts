import { expect, type Locator, type Page, test } from '@playwright/test'
import { Secret, TOTP } from 'otpauth'
import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import sharp from 'sharp'

import config from '../../src/payload.config.js'
import type { Article, ClassificationNode, User } from '../../src/payload-types'
import { publishable } from '../helpers/checklist'
import { expectNoA11yViolations } from '../helpers/a11y'
import { openDetails } from '../helpers/articleForm'
import { login } from '../helpers/login'
import { testUser } from '../helpers/seedUser'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * Every role's path through the running site (P5-04): the permission matrix of docs/PLAN.md §8
 * as each person meets it, signed in with their own password and code, in their own browser.
 * tests/int/permission-matrix.int.spec.ts holds the full table at the server's door; here each
 * role does its work on screen, is refused what is not its own (in the menu, at the address and
 * by the API), and a visitor sees only what came of it.
 *
 * The staff: a Super Admin; the editor of domain A and their reviewer; and the editor of
 * domain B, who is also a knowledge engineer.
 */

const PASSWORD = testUser.password
const stamp = Date.now()
const tag = `e2e-roles-${stamp}`
const { next: nextCode, issued } = codeMaker()

const STAFF = ['admin', 'editor', 'reviewer', 'engineer'] as const
type Staff = (typeof STAFF)[number]

/** Sections of the admin by who has them, matching each collection's own rules. */
const SUPER_ADMIN_ONLY = [
  '/collections/audit-log',
  '/collections/contact-messages',
  '/collections/newsletter-subscribers',
  '/collections/team-members',
  '/collections/documents',
  '/collections/infobox-templates',
  '/globals/home',
  '/globals/about',
  '/globals/site-settings',
  '/globals/editorial-policy',
  '/globals/theoretical-framework',
  '/globals/editorial-standards',
]
const EDITORS_TOO = ['/collections/feedback', '/collections/editorial-decisions']
const EVERYONE = [
  '/collections/articles',
  '/collections/media',
  '/collections/revision-requests',
  '/collections/node-proposals',
]
/** Their rows are the staff's own: the API refuses anyone else even a list. */
const CONFIDENTIAL = [
  'audit-log',
  'contact-messages',
  'newsletter-subscribers',
  'feedback',
  'editorial-decisions',
]

test.describe('Role paths', () => {
  test.describe.configure({ mode: 'serial', timeout: 120_000 })
  test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'needs the local database')

  let payload: Payload
  let ready: Awaited<ReturnType<typeof publishable>>
  let domainA: ClassificationNode
  let fieldA: ClassificationNode
  let domainB: ClassificationNode
  let users: Record<Staff, User>
  let pages: Record<Staff | 'visitor', Page>
  let live: Article
  let outside: Article

  const node = (name: string, data: Partial<ClassificationNode>) =>
    payload.create({
      collection: 'classification-nodes',
      data: {
        code: nextCode(),
        nameAr: `${name} ${tag}`,
        nameEn: `${name} ${tag}`,
        status: 'approved',
        ...data,
      } as RequiredDataFromCollectionSlug<'classification-nodes'>,
      overrideAccess: true,
    })
  const article = (name: string, data: Partial<Article> = {}) =>
    payload.create({
      collection: 'articles',
      data: {
        titleAr: `${name} ${tag}`,
        primaryNode: fieldA.id,
        ...ready,
        _status: 'published',
        ...data,
      } as RequiredDataFromCollectionSlug<'articles'>,
      draft: data._status === 'draft',
      overrideAccess: true,
    })
  const stored = (id: number, draft = false) =>
    payload.findByID({ collection: 'articles', id, draft, depth: 0, overrideAccess: true })

  test.beforeAll(async ({ browser }, testInfo) => {
    payload = await getPayload({ config })
    ready = await publishable(payload)
    domainA = await node('مجال أ', { level: 'L1' })
    fieldA = await node('حقل أ', {
      level: 'L2',
      parent: domainA.id,
      parentRelationType: 'genusSpecies',
    })
    domainB = await node('مجال ب', { level: 'L1' })

    const user = (name: Staff, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: {
          email: `${tag}-${name}@example.test`,
          name: `${name} ${tag}`,
          password: PASSWORD,
          totpSecret: testUser.totpSecret,
          role: 'reviewer',
          ...data,
        } as RequiredDataFromCollectionSlug<'users'>,
        overrideAccess: true,
      })
    const admin = await user('admin', { role: 'superAdmin' })
    const editor = await user('editor', { role: 'editor', scopeNodes: [domainA.id] })
    users = {
      admin,
      editor,
      reviewer: await user('reviewer', { supervisor: editor.id }),
      engineer: await user('engineer', {
        role: 'editor',
        scopeNodes: [domainB.id],
        capabilities: ['knowledgeEngineer'],
      }),
    }
    live = await article('مقالة منشورة', { summary: 'الموجز الأول.' })
    outside = await article('مقالة خارج النطاق', { primaryNode: domainB.id })

    const open = async () =>
      (await browser.newContext({ baseURL: testInfo.project.use.baseURL, locale: 'ar' })).newPage()
    const signedIn = async (name: Staff) => {
      const page = await open()
      await login({
        page,
        user: {
          email: users[name].email,
          password: PASSWORD,
          totpSecret: testUser.totpSecret,
        },
      })
      return [name, page] as const
    }
    pages = {
      visitor: await open(),
      ...(Object.fromEntries(await Promise.all(STAFF.map(signedIn))) as Record<Staff, Page>),
    }
  })

  test.afterAll(async () => {
    const { docs } = await payload.find({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      draft: true,
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
    const ids = docs.map((d) => d.id)
    // Withdrawals and decisions refuse deletion by design; tests remove theirs below the hooks.
    for (const collection of ['editorial-decisions', 'article-withdrawals'] as const) {
      await payload.db.deleteMany({ collection, where: { article: { in: ids } } })
    }
    for (const id of ids) {
      await payload.delete({ collection: 'articles', id, overrideAccess: true })
    }
    for (const [collection, field] of [
      ['media', 'alt'],
      ['authors', 'nameAr'],
    ] as const) {
      await payload.delete({
        collection,
        where: { [field]: { like: tag } },
        overrideAccess: true,
      })
    }
    await cleanupTree(payload, { tag, codes: issued })
    await Promise.all(Object.values(pages ?? {}).map((p) => p.context().close()))
  })

  // -------------------------------------------------------------------------------------
  // What the paths share
  // -------------------------------------------------------------------------------------

  /** A request to the API from the person's own page, with their own session; its status. */
  const api = (page: Page, method: string, path: string, body?: unknown) =>
    page.evaluate(
      async ([method, path, body]) =>
        (
          await fetch(`/api${path}`, {
            method,
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
          })
        ).status,
      [method, path, body] as const,
    )

  const publishButton = (page: Page) => page.getByRole('button', { name: 'نشر التّغييرات' })
  const editArticle = async (page: Page, id: number) => {
    await page.goto(`/admin/collections/articles/${id}`)
    await expect(page.locator('#field-titleAr')).toBeVisible()
  }
  /** Opens the document's «more» menu. */
  const moreMenu = async (page: Page) => {
    await page.locator('.doc-controls__popup button').first().click()
    await expect(page.locator('#action-create')).toBeVisible()
  }

  /** Signs the quality checklist, as every published version asks of its editor. */
  const sign = async (page: Page) => {
    await page.getByText('قائمة الجودة', { exact: true }).click()
    // The fields under the list are drawn once they are near the screen.
    await page
      .locator('.mk-checklist__items > li')
      .last()
      .evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await page.getByLabel('أُقرّ، بصفتي المحرر العلمي، باستيفاء بنود القائمة').check()
  }

  /** Picks an option of one of the admin's select fields by its text. */
  const pick = async (page: Page, field: Locator, text: string) => {
    await field.locator('input').first().fill(text)
    await page.locator('.rs__option', { hasText: text }).first().click()
  }

  /** The article as a visitor reads it, once the site has caught up with the save. */
  const visitorReads = async (of: Article, text: string) =>
    expect(async () => {
      expect((await pages.visitor.goto(`/a/${of.code}`))?.status()).toBe(200)
      await expect(pages.visitor.locator('main')).toContainText(text, { timeout: 1_000 })
    }).toPass({ timeout: 20_000 })

  // -------------------------------------------------------------------------------------
  // The visitor
  // -------------------------------------------------------------------------------------

  test('a visitor walks from the home page to an article and on to its author', async () => {
    const page = pages.visitor
    await page.goto('/')
    await page.locator('main').getByRole('link', { name: domainA.nameAr }).click()
    await expect(page.locator('h1')).toHaveText(domainA.nameAr)
    await page.locator('main').getByRole('link', { name: fieldA.nameAr }).first().click()
    await expect(page.locator('h1')).toHaveText(fieldA.nameAr)
    await page.locator('main').getByRole('link', { name: live.titleAr }).first().click()
    await expect(page.locator('h1')).toHaveText(live.titleAr)
    await expect(page.locator('main')).toContainText('الموجز الأول.')
    expect(decodeURI(new URL(page.url()).pathname)).toBe(`/مقالة/${live.slug}`)
    const author = await payload.findByID({ collection: 'authors', id: ready.authors[0] })
    await page.locator('main').getByRole('link', { name: author.nameAr }).first().click()
    await expect(page.locator('h1')).toHaveText(author.nameAr)
    await expect(page.locator('main')).toContainText(live.titleAr)
  })

  test('a visitor is kept out of the admin, of drafts and of staff records', async () => {
    const page = pages.visitor
    const draft = await article('مسودة لا تُقرأ', { _status: 'draft' })
    for (const path of ['', `/collections/articles/${draft.id}`, '/globals/home']) {
      await page.goto(`/admin${path}`)
      await expect(page).toHaveURL(/\/admin\/login/)
    }
    expect((await page.goto(`/a/${draft.code}`))?.status()).toBe(404)
    await expect(page.locator('main')).not.toContainText(draft.titleAr)

    expect(await api(page, 'GET', `/articles/${draft.id}?draft=true`)).toBe(404)
    for (const slug of [...CONFIDENTIAL, 'users', 'revision-requests', 'node-proposals']) {
      expect(await api(page, 'GET', `/${slug}`), slug).toBe(403)
    }
    expect(await api(page, 'PATCH', `/articles/${live.id}`, { summary: 'عبث' })).toBe(403)
    expect(await api(page, 'POST', '/articles', { titleAr: `عبث ${tag}` })).toBe(403)
    expect(await api(page, 'POST', '/users/invite', { email: `${tag}-x@example.test` })).toBe(403)
    expect((await stored(live.id)).summary).toBe('الموجز الأول.')
  })

  // -------------------------------------------------------------------------------------
  // The menu, the address and the API agree on whose a section is
  // -------------------------------------------------------------------------------------

  const SECTIONS: Record<Staff, { has: string[]; not: string[] }> = {
    admin: { has: [...EVERYONE, ...EDITORS_TOO, ...SUPER_ADMIN_ONLY], not: [] },
    editor: { has: [...EVERYONE, ...EDITORS_TOO], not: SUPER_ADMIN_ONLY },
    engineer: { has: [...EVERYONE, ...EDITORS_TOO], not: SUPER_ADMIN_ONLY },
    reviewer: { has: EVERYONE, not: [...EDITORS_TOO, ...SUPER_ADMIN_ONLY] },
  }
  for (const who of STAFF) {
    test(`${who}: the menu holds their sections, and the others are closed to them`, async () => {
      const page = pages[who]
      const { has, not } = SECTIONS[who]
      await page.goto('/admin')
      const menu = page.locator('nav')
      for (const path of has) {
        await expect(menu.locator(`a[href$="/admin${path}"]`), path).not.toHaveCount(0)
      }
      for (const path of not) {
        await expect(menu.locator(`a[href$="/admin${path}"]`), path).toHaveCount(0)
      }
      for (const path of not) {
        const slug = path.split('/').pop()!
        if (CONFIDENTIAL.includes(slug)) {
          expect(await api(page, 'GET', `/${slug}`), slug).toBe(403)
        }
        // Creating a row, or saving a global, is refused before the data is looked at.
        const at = path.replace('/collections', '')
        expect(await api(page, 'POST', at, {}), `POST ${at}`).toBe(403)
        await page.goto(`/admin${path}`)
        await expect(page.locator('.not-found, .unauthorized').first(), path).toBeVisible()
      }
    })
  }

  // -------------------------------------------------------------------------------------
  // The reviewer, with their editor
  // -------------------------------------------------------------------------------------

  test('a reviewer’s changes go back once, are resubmitted, and reach readers when approved', async () => {
    const { reviewer, editor } = pages
    await editArticle(reviewer, live.id)
    await expect(publishButton(reviewer)).toHaveCount(0)
    const summary = reviewer.locator('#field-summary')
    const draftSummary = async () => (await stored(live.id, true)).summary
    await summary.fill('موجز المراجع.')
    await expect.poll(draftSummary, { timeout: 15_000 }).toBe('موجز المراجع.')
    const panel = reviewer.locator('.mk-revision-submit')
    await panel.getByRole('button', { name: 'تقديم للمراجعة' }).click()
    await expect(panel.getByRole('status')).toContainText('بانتظار مراجعة المحرر')

    // The editor is told at the top of the menu, and sends it back saying why.
    await editor.goto('/admin')
    await editor.locator('.mk-revision-badge').click()
    await editor.locator('table').getByRole('link').first().click()
    const review = editor.locator('.mk-review')
    await expect(review.getByRole('heading', { level: 2 })).toHaveText(live.titleAr)
    await review.getByRole('textbox').fill('اذكر النتيجة في الموجز.')
    await review.getByRole('button', { name: 'طلب تعديلات' }).click()
    await expect(review.locator('.mk-review__status')).toHaveText('مطلوب تعديلات')
    const request = editor.url()

    // The reviewer is told in turn, reads the comment, edits and resubmits.
    await reviewer.goto('/admin')
    await expect(reviewer.locator('.mk-revision-badge')).toContainText('طلبات تنتظر تعديلاتك')
    await reviewer.goto(request)
    await expect(reviewer.getByText('اذكر النتيجة في الموجز.')).toBeVisible()
    await expect(reviewer.getByRole('button', { name: 'اعتماد ونشر' })).toHaveCount(0)
    await editArticle(reviewer, live.id)
    await summary.fill('موجز المراجع، وفيه النتيجة.')
    await expect.poll(draftSummary, { timeout: 15_000 }).toBe('موجز المراجع، وفيه النتيجة.')
    await panel.getByRole('button', { name: /إعادة/ }).click()
    await expect(panel.getByRole('status')).toContainText('بانتظار مراجعة المحرر')

    // Readers still have the first text, until the editor approves.
    await visitorReads(live, 'الموجز الأول.')
    await editor.goto(request)
    await review.getByRole('button', { name: 'اعتماد ونشر' }).click()
    await review.getByRole('button', { name: 'تأكيد النشر' }).click()
    await expect(review.locator('.mk-review__status')).toHaveText('معتمد ومنشور')
    await visitorReads(live, 'موجز المراجع، وفيه النتيجة.')
  })

  test('a reviewer’s image waits for an editor before readers can have it', async () => {
    const { reviewer, editor, visitor } = pages
    const alt = `صورة ${tag}`
    await reviewer.goto('/admin/collections/media/create')
    await reviewer.locator('input[type="file"]').setInputFiles({
      name: `${tag}.png`,
      mimeType: 'image/png',
      buffer: await sharp({ create: { width: 80, height: 60, channels: 3, background: '#567' } })
        .png()
        .toBuffer(),
    })
    await reviewer.locator('#field-alt').fill(alt)
    await reviewer.locator('#field-credit').fill('المصوّر')
    await pick(reviewer, reviewer.locator('#field-license'), 'CC0')
    await reviewer.locator('#action-save').click()
    await expect(reviewer).toHaveURL(/\/collections\/media\/\d+/)
    const id = Number(new URL(reviewer.url()).pathname.split('/').pop())
    const status = async () =>
      (await payload.findByID({ collection: 'media', id, overrideAccess: true })).status
    expect(await status()).toBe('pending')
    await visitor.goto('/')
    expect(await api(visitor, 'GET', `/media/${id}`)).toBe(404)
    // Setting the status is dropped, not obeyed.
    await api(reviewer, 'PATCH', `/media/${id}`, { status: 'approved' })
    expect(await status()).toBe('pending')

    await editor.goto(`/admin/collections/media/${id}`)
    await pick(editor, editor.locator('#field-status'), 'معتمد')
    await editor.locator('#action-save').click()
    await expect.poll(status).toBe('approved')
    expect(await api(visitor, 'GET', `/media/${id}`)).toBe(200)
    expect(await api(reviewer, 'DELETE', `/media/${id}`)).toBe(403)
  })

  // -------------------------------------------------------------------------------------
  // The editor
  // -------------------------------------------------------------------------------------

  test('outside their domain, an editor and their reviewer read but change nothing', async () => {
    for (const who of ['editor', 'reviewer'] as const) {
      const page = pages[who]
      await editArticle(page, outside.id)
      await expect(page.locator('#field-summary')).toBeDisabled()
      await expect(publishButton(page)).toHaveCount(0)
      expect(
        await api(page, 'PATCH', `/articles/${outside.id}?draft=true`, { summary: 'عبث' }),
      ).toBe(403)
    }
    expect((await stored(outside.id, true)).summary).toBe(ready.summary)
  })

  test('an editor publishes in their domain, features the article, then archives it', async () => {
    const { editor, visitor } = pages
    const own = await article('مقالة المحرر')
    await editArticle(editor, own.id)
    await editor.locator('#field-summary').fill('نشره المحرر.')
    await openDetails(editor)
    await editor.locator('#field-featured').check()
    await sign(editor)
    await publishButton(editor).click()
    await expect.poll(async () => (await stored(own.id)).summary).toBe('نشره المحرر.')
    await visitorReads(own, 'نشره المحرر.')
    await expect(async () => {
      await visitor.goto('/')
      await expect(
        visitor
          .getByRole('region', { name: 'مقالات مختارة' })
          .getByRole('link', { name: own.titleAr }),
      ).toBeVisible({ timeout: 1_000 })
    }).toPass({ timeout: 20_000 })

    // Archiving is an editor's way to take an article down; deleting is not offered.
    await editArticle(editor, own.id)
    await moreMenu(editor)
    await expect(editor.getByRole('button', { name: 'حذف' })).toHaveCount(0)
    await editor.keyboard.press('Escape')
    expect(await api(editor, 'DELETE', `/articles/${own.id}`)).toBe(403)
    await openDetails(editor)
    await editor.locator('#field-archived').check()
    await publishButton(editor).click()
    await expect.poll(async () => (await stored(own.id)).archived).toBe(true)
    await expect(async () => {
      expect((await visitor.goto(`/a/${own.code}`))?.status()).toBe(404)
      await expect(visitor.locator('.mk-withdrawn__strip')).toContainText('مقالة مؤرشفة', {
        timeout: 1_000,
      })
    }).toPass({ timeout: 20_000 })
  })

  test('nobody publishes an article they wrote: its editor is refused, another publishes it', async () => {
    const { editor, admin } = pages
    const author = await payload.create({
      collection: 'authors',
      data: {
        nameAr: `المحرر المؤلف ${tag}`,
        user: users.editor.id,
      } as RequiredDataFromCollectionSlug<'authors'>,
      overrideAccess: true,
    })
    const own = await article('مقالة بقلم محررها', { authors: [author.id], _status: 'draft' })
    await editArticle(editor, own.id)
    await publishButton(editor).click()
    await expect(editor.getByText('أنت من مؤلفي هذه المقالة').first()).toBeVisible()
    expect((await stored(own.id))._status).toBe('draft')

    await editArticle(admin, own.id)
    await publishButton(admin).click()
    await expect.poll(async () => (await stored(own.id))._status).toBe('published')
  })

  // -------------------------------------------------------------------------------------
  // The tree: anyone proposes, the knowledge engineer screens, leadership decides
  // -------------------------------------------------------------------------------------

  test('a reviewer proposes a major tree change; the engineer screens it, the Super Admin decides', async () => {
    const { reviewer, engineer, admin } = pages
    await reviewer.goto('/admin/collections/node-proposals/create')
    await pick(reviewer, reviewer.locator('#field-kind'), 'أرشفة مدخل')
    await pick(reviewer, reviewer.locator('#field-target'), fieldA.nameAr)
    await reviewer.locator('#field-justification').fill('لم يعد له مادة.')
    await reviewer.locator('#action-save').click()
    await expect(reviewer).toHaveURL(/\/collections\/node-proposals\/\d+/)
    const path = new URL(reviewer.url()).pathname
    const panelOf = (page: Page) => page.locator('section.mk-proposal')
    const statusOf = (page: Page) => panelOf(page).locator('.mk-review__status')
    await expect(statusOf(reviewer)).toHaveText('بانتظار الفحص')
    await expect(panelOf(reviewer).getByText('جوهري', { exact: true })).toBeVisible()
    await expect(panelOf(reviewer).getByRole('button', { name: 'اجتاز الفحص' })).toHaveCount(0)
    // Another editor, with no part in it, has no such proposal.
    expect(await api(pages.editor, 'GET', path.replace('/admin/collections', ''))).toBe(404)

    await engineer.goto(path)
    await panelOf(engineer).getByRole('button', { name: 'اجتاز الفحص' }).click()
    await expect(statusOf(engineer)).toHaveText('بانتظار القرار')
    await expect(panelOf(engineer).getByRole('button', { name: 'اعتماد الطلب' })).toHaveCount(0)

    await admin.goto(path)
    await panelOf(admin).getByRole('textbox', { name: 'أسباب القرار' }).fill('ما زالت له مقالات.')
    await panelOf(admin).getByRole('button', { name: 'رفض الطلب' }).click()
    await panelOf(admin).getByRole('button', { name: 'تأكيد: رفض الطلب' }).click()
    await expect(statusOf(admin)).toHaveText('مرفوض')

    await reviewer.goto(path)
    await expect(statusOf(reviewer)).toHaveText('مرفوض')
    await expect(panelOf(reviewer).getByText('ما زالت له مقالات.')).toBeVisible()
  })

  // -------------------------------------------------------------------------------------
  // The Super Admin, and accounts from invitation to deactivation
  // -------------------------------------------------------------------------------------

  test('the Super Admin invites an editor, who sets a password and a code and works in their domain', async ({
    browser,
  }, testInfo) => {
    const { admin } = pages
    const email = `${tag}-invited@example.test`
    await admin.goto('/admin/collections/users')
    await admin.getByRole('button', { name: 'دعوة حساب جديد' }).click()
    await admin.locator('#field-invite-name').fill(`مدعو ${tag}`)
    await admin.locator('#field-invite-email').fill(email)
    await pick(admin, admin.locator('#field-invite-role'), 'محرر')
    await admin.getByRole('button', { name: 'إرسال الدعوة' }).click()
    const invited = async () =>
      (
        await payload.find({
          collection: 'users',
          where: { email: { equals: email } },
          depth: 0,
          showHiddenFields: true,
          overrideAccess: true,
        })
      ).docs[0]
    await expect.poll(async () => (await invited())?.role).toBe('editor')
    const account = await invited()

    // No email provider here, so the link is the Super Admin's to copy and hand over.
    const handed = admin.getByLabel('رابط اختيار كلمة المرور')
    await expect(handed).toBeFocused()
    const link = new URL(await handed.inputValue()).pathname
    await expectNoA11yViolations(admin, { include: '.mk-invite' })
    await admin.screenshot({ path: testInfo.outputPath('invite-link.png'), fullPage: true })
    await admin.getByRole('button', { name: 'نسخ الرابط' }).click()
    await expect(admin.locator('.mk-invite-link__status')).not.toBeEmpty()

    // Their domain is the Super Admin's to give.
    await admin.goto(`/admin/collections/users/${account.id}`)
    await pick(admin, admin.locator('#field-scopeNodes'), domainA.nameAr)
    await admin.locator('#action-save').click()
    await expect.poll(async () => (await invited()).scopeNodes).toEqual([domainA.id])

    // The link leads to a password, then to the authenticator, then to work.
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      locale: 'ar',
    })
    const page = await context.newPage()
    await page.goto(link)
    // Typing before the form is hydrated is lost, so it is filled again until it is taken.
    await expect(async () => {
      if (/\/admin\/reset/.test(page.url())) {
        await page.locator('#field-password').fill(PASSWORD)
        await page.locator('#field-confirm-password').fill(PASSWORD)
        await page.locator('button[type="submit"]').click()
      }
      await page.waitForURL(/\/admin\/setup-totp/, { timeout: 5_000 })
    }).toPass({ timeout: 25_000 })
    // Without the code they have no work to see, even by asking the API.
    expect(await api(page, 'GET', '/revision-requests')).toBe(403)
    const secret = (await page.locator('input[name="secret"]').inputValue()).trim()
    await expect(
      page.locator('input:not([name="token"]):not([type="hidden"])').first(),
    ).toBeFocused()
    await page.keyboard.type(new TOTP({ secret: Secret.fromBase32(secret) }).generate())
    await page.waitForURL(/\/admin$/)

    await editArticle(page, live.id)
    await expect(page.locator('#field-summary')).toBeEditable()
    await expect(publishButton(page)).toBeVisible()
    await editArticle(page, outside.id)
    await expect(page.locator('#field-summary')).toBeDisabled()
    await context.close()
  })

  test('the Super Admin withdraws an article, and alone may delete one', async () => {
    const { admin, visitor } = pages
    const gone = await article('مقالة تُسحب', { summary: 'نص مسحوب.' })
    await visitorReads(gone, 'نص مسحوب.')
    expect(
      await api(pages.editor, 'POST', '/article-withdrawals', {
        article: gone.id,
        reason: 'عبث',
        scientificEditor: users.editor.id,
      }),
    ).toBe(403)

    await admin.goto('/admin/collections/article-withdrawals/create')
    await pick(admin, admin.locator('#field-article'), gone.titleAr)
    await admin.locator('#field-reason').fill('ثبت خطأ في المصدر.')
    await pick(admin, admin.locator('#field-scientificEditor'), users.editor.email)
    await admin.locator('#action-save').click()
    await expect(admin).toHaveURL(/\/article-withdrawals\/\d+/)
    await visitorReads(gone, 'ثبت خطأ في المصدر.')
    await expect(visitor.locator('main')).not.toContainText('نص مسحوب.')

    const draft = await article('مسودة تُحذف', { _status: 'draft' })
    await editArticle(admin, draft.id)
    await moreMenu(admin)
    await admin.locator('#action-delete').click()
    await admin.locator('#confirm-action').click()
    await expect(admin).toHaveURL(/\/collections\/articles(\?.*)?$/)
    const { totalDocs } = await payload.count({
      collection: 'articles',
      where: { id: { equals: draft.id } },
      overrideAccess: true,
    })
    expect(totalDocs).toBe(0)
  })

  test('an editor deactivates their reviewer, who is signed out and cannot sign in again', async () => {
    const { editor, reviewer } = pages
    await editor.goto(`/admin/collections/users/${users.engineer.id}`)
    await expect(editor.getByText('لم يتم العثور على المستند')).toBeVisible()
    await editor.goto(`/admin/collections/users/${users.reviewer.id}`)
    await editor.locator('#field-active').uncheck()
    await editor.locator('#action-save').click()
    await expect
      .poll(
        async () =>
          (
            await payload.findByID({
              collection: 'users',
              id: users.reviewer.id,
              overrideAccess: true,
            })
          ).active,
      )
      .toBe(false)

    await reviewer.goto(`/admin/collections/articles/${live.id}`)
    await expect(reviewer).toHaveURL(/\/admin\/login/)
    await reviewer.locator('#field-email').fill(users.reviewer.email)
    await reviewer.locator('#field-password').fill(PASSWORD)
    await reviewer.locator('button[type="submit"]').click()
    await expect(reviewer.getByText('هذا الحساب معطّل.')).toBeVisible()
    await expect(reviewer).toHaveURL(/\/admin\/login/)
  })
})
