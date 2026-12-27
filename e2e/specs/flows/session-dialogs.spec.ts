import type { Locator, Page } from '@playwright/test'
import { join } from 'node:path'
import { Api, idOf } from '../../support/api.ts'
import { ADMIN, BASE_URL, EDITOR, EXTRA_PORTS, WORK_DIR } from '../../support/env.ts'
import { startExtraServer, type ExtraServer } from '../../support/extra-server.ts'
import { expect, test } from '../../support/fixtures.ts'
import { headerAction } from '../../support/header.ts'
import { gradientPng } from '../../support/png.ts'

test.use({ storageState: { cookies: [], origins: [] } })

const REVIEW_URL = `http://127.0.0.1:${EXTRA_PORTS.sessionDialogs}`
let review: ExtraServer | undefined

test.beforeAll(async () => {
  review = await startExtraServer(EXTRA_PORTS.sessionDialogs, join(WORK_DIR, 'session-dialogs'), {
    KESTREL_PLAYGROUND_WORKFLOW: 'review',
  })
  const api = await new Api(REVIEW_URL).login(ADMIN.username, ADMIN.password)
  await api.call('POST', '/users', { username: EDITOR.username, password: EDITOR.password, roles: ['editor'] })
})

test.afterAll(async () => {
  await review?.stop()
  review = undefined
})

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

type Reply = 'live' | 'reauth' | 'warning'

async function sessionReplies(page: Page): Promise<(reply: Reply) => void> {
  let reply: Reply = 'live'
  await page.route(
    (url) => url.pathname === '/api/admin/schema',
    async (route) => {
      const response = await route.fetch()
      const schema: unknown = await response.json()
      if (!isRecord(schema) || !isRecord(schema.capabilities)) throw new Error('the schema carries no capabilities')
      await route.fulfill({
        response,
        json: {
          ...schema,
          capabilities: { ...schema.capabilities, sessionTimes: { method: 'GET', path: '/e2e-session' } },
        },
      })
    },
  )
  await page.route(
    (url) => url.pathname === '/api/e2e-session',
    async (route) => {
      if (reply === 'reauth') {
        reply = 'live'
        await route.fulfill({
          status: 403,
          json: { error: 'confirm the password', code: 'REAUTH_REQUIRED', retryable: false },
        })
        return
      }
      await route.fulfill({
        json: { idleTimeoutSeconds: 900, idleRemainingSeconds: reply === 'warning' ? 60 : 900, remainingSeconds: 3600 },
      })
    },
  )
  return (next) => {
    reply = next
  }
}

async function signIn(page: Page, origin: string, account: { username: string; password: string }): Promise<void> {
  await page.goto(`${origin}/admin/login`)
  await page.getByRole('textbox', { name: 'Benutzername' }).fill(account.username)
  await page.getByLabel('Passwort', { exact: true }).fill(account.password)
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page).not.toHaveURL(/\/admin\/login/)
}

const focusWindow = (page: Page): Promise<boolean> => page.evaluate(() => window.dispatchEvent(new Event('focus')))

async function expectOnTop(dialog: Locator): Promise<void> {
  await expect(dialog).toBeVisible()
  await expect
    .poll(
      () =>
        dialog.evaluate((element) => {
          const box = element.getBoundingClientRect()
          const points = [
            [0.5, 0.5],
            [0.04, 0.08],
            [0.96, 0.92],
          ]
          return points.every(([x = 0, y = 0]) =>
            element.contains(document.elementFromPoint(box.x + box.width * x, box.y + box.height * y)),
          )
        }),
      { message: 'covered by something else' },
    )
    .toBe(true)
  await expect
    .poll(() => dialog.evaluate((element) => element.contains(document.activeElement)), {
      message: 'without the focus',
    })
    .toBe(true)
}

async function uploadImage(page: Page, origin: string, name: string): Promise<void> {
  await page.goto(`${origin}/admin/media`)
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Hochladen', exact: true }).click()
  await (await chooser).setFiles({ name, mimeType: 'image/png', buffer: gradientPng(64, 64) })
  await page.getByRole('dialog', { name: 'Dateien hochladen' }).getByRole('button', { name: '1 hochladen' }).click()
  await expect(page.getByRole('dialog', { name: 'Dateien hochladen' })).toBeHidden()
}

async function openViewer(page: Page, origin: string, name: string): Promise<void> {
  await uploadImage(page, origin, name)
  await page
    .getByRole('button', { name: new RegExp(name) })
    .first()
    .click()
  await page.getByRole('button', { name: 'Alle Details' }).click()
  await expect(page.getByRole('dialog', { name })).toBeVisible()
}

async function openPage(page: Page, origin: string, slug: string): Promise<{ api: Api; id: string }> {
  const api = await new Api(origin).login(ADMIN.username, ADMIN.password)
  const id = idOf(await api.call('POST', '/pages', { locale: 'de', slug, title: 'Sitzung', status: 'draft' }))
  await page.goto(`${origin}/admin/pages/${id}?locale=de`)
  await expect(page.getByRole('textbox', { name: 'Titel', exact: true })).toHaveValue('Sitzung')
  return { api, id }
}

const UNDERNEATH: {
  name: string
  origin: string
  open: (page: Page, origin: string, run: string) => Promise<Locator>
}[] = [
  {
    name: 'the crop editor',
    origin: BASE_URL,
    open: async (page, origin, run) => {
      await openViewer(page, origin, `crop-${run}.png`)
      await page.getByRole('button', { name: 'Zuschneiden' }).click()
      return page.getByRole('dialog', { name: /^Ausschnitt:/ })
    },
  },
  {
    name: 'the replace file dialog',
    origin: BASE_URL,
    open: async (page, origin, run) => {
      await openViewer(page, origin, `replace-${run}.png`)
      await page.getByRole('button', { name: 'Datei ersetzen' }).click()
      return page.getByRole('dialog', { name: /^„.+“ ersetzen\?$/ })
    },
  },
  {
    name: 'the new folder dialog',
    origin: BASE_URL,
    open: async (page, origin) => {
      await page.goto(`${origin}/admin/media`)
      await page.getByRole('button', { name: 'Ordner anlegen' }).first().click()
      const dialog = page.getByRole('dialog', { name: 'Ordner anlegen' })
      await dialog.getByRole('textbox').fill('Sommer')
      return dialog
    },
  },
  {
    name: 'the upload dialog',
    origin: BASE_URL,
    open: async (page, origin, run) => {
      await page.goto(`${origin}/admin/media`)
      const chooser = page.waitForEvent('filechooser')
      await page.getByRole('button', { name: 'Hochladen', exact: true }).click()
      await (await chooser).setFiles({ name: `upload-${run}.png`, mimeType: 'image/png', buffer: gradientPng(64, 64) })
      return page.getByRole('dialog', { name: 'Dateien hochladen' })
    },
  },
  {
    name: 'the page history',
    origin: BASE_URL,
    open: async (page, origin, run) => {
      await openPage(page, origin, `history-${run}`)
      await headerAction(page, 'Versionen')
      return page.getByRole('dialog', { name: 'Versionen' })
    },
  },
  {
    name: 'the conflict dialog',
    origin: BASE_URL,
    open: async (page, origin, run) => {
      const { api, id } = await openPage(page, origin, `conflict-${run}`)
      await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('Sitzung, meine')
      await api.write('PATCH', `/pages/${id}`, { locale: 'de', title: 'Sitzung, fremde' })
      await page.getByRole('button', { name: 'Speichern' }).click()
      return page.getByRole('dialog', { name: 'Inzwischen geändert' })
    },
  },
  {
    name: 'a date picker in a dialog',
    origin: REVIEW_URL,
    open: async (page, origin, run) => {
      await openPage(page, origin, `schedule-${run}`)
      const more = page.locator('.record-actions__more')
      await more.click()
      await page
        .getByRole('menuitem', { name: /^Planen:/ })
        .first()
        .click()
      const dialog = page.getByRole('dialog', { name: /^Planen:/ })
      await dialog.locator('.ui-datepicker__trigger').first().click()
      await expectOnTop(page.locator('.ui-datepicker__content'))
      return dialog
    },
  },
]

for (const [index, under] of UNDERNEATH.entries()) {
  test(`dialogs about the session lie above ${under.name}`, async ({ page, context }) => {
    const reply = await sessionReplies(page)
    await signIn(page, under.origin, ADMIN)
    const below = await under.open(page, under.origin, `${index}-${Date.now()}`)
    await expect(below).toBeAttached()

    reply('reauth')
    await focusWindow(page)
    const reauth = page.getByRole('dialog', { name: 'Passwort erneut eingeben' })
    await expectOnTop(reauth)
    await reauth.getByRole('button', { name: 'Abbrechen' }).click()
    await expect(reauth).toBeHidden()
    await expect
      .poll(() =>
        page.evaluate(() => document.activeElement?.closest('[role="dialog"], [role="application"]') !== null),
      )
      .toBe(true)

    reply('warning')
    await focusWindow(page)
    const idle = page.getByRole('dialog', { name: 'Anmeldung endet bald' })
    await expectOnTop(idle)
    reply('live')
    await idle.getByRole('button', { name: 'Angemeldet bleiben' }).click()
    await expect(idle).toBeHidden()

    const second = await context.newPage()
    await second.goto(`${under.origin}/admin`)
    await second.getByRole('button', { name: 'Konto' }).click()
    await second.getByRole('menuitem', { name: 'Abmelden' }).click()
    await expect(second).toHaveURL(/\/admin\/login/)
    await signIn(second, under.origin, EDITOR)
    await page.bringToFront()
    await focusWindow(page)
    const changed = page.getByRole('dialog', { name: 'Anderes Konto angemeldet' })
    await expectOnTop(changed)
    await page.waitForTimeout(700)
    await changed.getByRole('button', { name: 'Noch nicht' }).click()
    await expect(changed).toBeHidden()
    await expect
      .poll(
        () => page.evaluate(() => document.activeElement?.closest('[role="dialog"], [role="application"]') !== null),
        { message: 'the focus did not go back' },
      )
      .toBe(true)
  })
}

test('the focus goes into a dialog that opened while one about the session was shown', async ({ page }) => {
  const reply = await sessionReplies(page)
  await signIn(page, BASE_URL, ADMIN)
  const { api, id } = await openPage(page, BASE_URL, `over-${Date.now()}`)
  await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('Sitzung, meine')
  await api.write('PATCH', `/pages/${id}`, { locale: 'de', title: 'Sitzung, fremde' })
  let release = (): void => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(
    (url) => url.pathname === `/api/pages/${id}`,
    async (route) => {
      if (route.request().method() === 'PATCH') await held
      await route.fallback()
    },
  )
  await page.getByRole('button', { name: 'Speichern' }).click()

  reply('warning')
  await focusWindow(page)
  const idle = page.getByRole('dialog', { name: 'Anmeldung endet bald' })
  await expectOnTop(idle)
  release()
  const conflict = page.locator('[role="dialog"]').filter({ hasText: 'Inzwischen geändert' })
  await expect(conflict).toBeAttached()
  await expectOnTop(idle)

  reply('live')
  await idle.getByRole('button', { name: 'Angemeldet bleiben' }).click()
  await expect(idle).toBeHidden()
  await page.waitForTimeout(500)
  await expectOnTop(conflict)
})
