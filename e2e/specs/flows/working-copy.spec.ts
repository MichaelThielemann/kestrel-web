import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { Api, idOf, isRecord } from '../../support/api.ts'
import { ADMIN, EXTRA_PORTS, WORK_DIR } from '../../support/env.ts'
import { startExtraServer, type ExtraServer } from '../../support/extra-server.ts'
import { expect, test } from '../../support/fixtures.ts'
import { headerAction } from '../../support/header.ts'

const SERVER_URL = `http://127.0.0.1:${EXTRA_PORTS.workingCopy}`
const DIR = join(WORK_DIR, 'working-copy')
let server: ExtraServer | undefined

test.use({ baseURL: SERVER_URL, storageState: { cookies: [], origins: [] } })
test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  server = await startExtraServer(EXTRA_PORTS.workingCopy, DIR, {
    KESTREL_PLAYGROUND_WORKING_COPY: '1',
    KESTREL_PLAYGROUND_WORKFLOW: 'review',
  })
})

test.afterAll(async () => {
  await server?.stop()
  server = undefined
})

async function signIn(page: Page, account: { username: string; password: string }): Promise<void> {
  await page.goto('/admin')
  await page.getByRole('textbox', { name: 'Benutzername' }).fill(account.username)
  await page.getByLabel('Passwort', { exact: true }).fill(account.password)
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible()
}

test('the working copy filter lists the matching pages flat and brings the tree back', async ({ page }) => {
  const admin = await new Api(SERVER_URL).login(ADMIN.username, ADMIN.password)
  const create = async (slug: string, title: string): Promise<string> =>
    idOf(await admin.call('POST', '/pages', { locale: 'de', slug, title, status: 'draft', body: [] }))
  await create('unveraendert', 'Unverändert')
  const id = await create(
    'geaendert',
    'Geändert nach der Veröffentlichung, mit einem Titel, der die Spalte bei schmalem Fenster ganz für sich braucht',
  )

  await signIn(page, ADMIN)
  await page.goto('/admin/pages?locale=de')
  const filter = page.getByRole('button', { name: 'Mit Arbeitskopie' })
  const views = page.getByRole('group', { name: 'Anzeigen als' })
  await expect(page.getByRole('treegrid')).toBeVisible()
  await filter.click()
  await expect(page.getByText('Keine Arbeitskopien')).toBeVisible()
  await expect(views.getByRole('button', { name: 'Liste' })).toHaveAttribute('aria-pressed', 'true')
  await filter.click()
  await expect(page.getByRole('treegrid')).toBeVisible()

  const draft = await admin.versionOf(`/pages/${id}?locale=de`)
  await admin.call('POST', `/admin/pages/${id}/transitions/publish?locale=de&expectedUpdatedAt=${String(draft)}`, {})
  const version = await admin.versionOf(`/pages/${id}?locale=de`)
  await admin.call('PUT', `/admin/pages/${id}/working-copy?locale=de&expectedUpdatedAt=${String(version)}`, {
    slug: 'geaendert',
    title: 'Geändert',
    body: [],
  })

  await page.reload()
  await expect(page.getByRole('treegrid')).toBeVisible()
  await filter.click()
  const rows = page.locator('.list-table tbody tr')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('Geändert')
  await expect(rows.locator('[data-test="working-copy-badge"]').filter({ visible: true })).toBeVisible()
  const badgeTops = async (): Promise<number[]> =>
    Promise.all(
      ['Veröffentlicht', 'Arbeitskopie'].map(
        async (name) => (await rows.getByText(name, { exact: true }).filter({ visible: true }).boundingBox())?.y ?? -1,
      ),
    )
  const [wideLive = 0, wideCopy = 0] = await badgeTops()
  expect(wideCopy).toBe(wideLive)
  await page.setViewportSize({ width: 1100, height: 900 })
  await expect
    .poll(async () => {
      const [live = 0, copy = 0] = await badgeTops()
      return copy > live
    })
    .toBe(true)
  await page.setViewportSize({ width: 1440, height: 900 })
  await views.getByRole('button', { name: 'Baum' }).click()
  await expect(page.getByRole('treegrid')).toBeVisible()
  await expect(filter).toHaveAttribute('aria-pressed', 'false')
})

test('a live entry saved by an editor stays as published until another person applies the working copy', async ({
  page,
  request,
}) => {
  const admin = await new Api(SERVER_URL).login(ADMIN.username, ADMIN.password)
  const author = { username: 'kopie-autor', password: 'kopie autor passphrase' }
  await admin.call('POST', '/users', { ...author, roles: ['editor'] })
  const authorApi = await new Api(SERVER_URL).login(author.username, author.password)
  const id = idOf(
    await admin.call('POST', '/blog', {
      locale: 'de',
      slug: 'kopie',
      title: 'Veröffentlicht',
      status: 'draft',
      body: [],
    }),
  )
  const transition = async (api: Api, name: string): Promise<void> => {
    const version = await api.versionOf(`/blog/${id}?locale=de`)
    await api.call('POST', `/admin/blog/${id}/transitions/${name}?locale=de&expectedUpdatedAt=${String(version)}`, {})
  }
  await transition(authorApi, 'submit')
  await transition(admin, 'approve')

  await signIn(page, author)
  await page.goto(`/admin/blog/${id}?locale=de`)
  const title = page.getByRole('textbox', { name: 'Titel', exact: true })
  await expect(title).toHaveValue('Veröffentlicht')
  await title.fill('Neue Fassung')

  const saved = page.waitForResponse(
    (response) => response.request().method() === 'PUT' && /\/working-copy$/.test(new URL(response.url()).pathname),
  )
  await page.getByRole('button', { name: 'Speichern: in die Arbeitskopie' }).click()
  expect((await saved).status()).toBe(200)
  await expect(
    page.locator('.record-actions .editor-status-copy:not([aria-hidden]) .editor-status-copy__badge'),
  ).toHaveText('Änderungen nicht live')

  const stored = await admin.call('GET', `/admin/blog/${id}?locale=de`)
  expect(isRecord(stored) ? stored.title : null).toBe('Veröffentlicht')
  const published = async (): Promise<unknown> => {
    const body: unknown = await (await request.get(`/api/blog/${id}?locale=de`)).json()
    return isRecord(body) ? body.title : null
  }
  expect(await published()).toBe('Veröffentlicht')

  const applied = await admin.raw(
    'POST',
    `/admin/blog/${id}/working-copy/apply?locale=de&expectedUpdatedAt=${String((await admin.call('GET', `/admin/blog/${id}/working-copy?locale=de`)).updatedAt)}`,
    {},
  )
  expect(applied.status, applied.text).toBeLessThan(300)

  expect(await published()).toBe('Neue Fassung')
  const after = await admin.raw('GET', `/admin/blog/${id}/working-copy?locale=de`)
  expect(after.status === 404 || after.text === 'null' || after.text === '{}').toBe(true)
})

test('a working copy applied after the entry went offline warns first and is then saved as the ordinary version', async ({
  page,
}) => {
  const admin = await new Api(SERVER_URL).login(ADMIN.username, ADMIN.password)
  const author = { username: 'offline-autor', password: 'offline autor passphrase' }
  await admin.call('POST', '/users', { ...author, roles: ['editor'] })
  const authorApi = await new Api(SERVER_URL).login(author.username, author.password)
  const id = idOf(
    await admin.call('POST', '/blog', {
      locale: 'de',
      slug: 'offline',
      title: 'Veröffentlicht',
      status: 'draft',
      body: [],
    }),
  )
  const transition = async (api: Api, name: string): Promise<void> => {
    const version = await api.versionOf(`/blog/${id}?locale=de`)
    await api.call('POST', `/admin/blog/${id}/transitions/${name}?locale=de&expectedUpdatedAt=${String(version)}`, {})
  }
  await transition(authorApi, 'submit')
  await transition(admin, 'approve')
  const version = await authorApi.versionOf(`/blog/${id}?locale=de`)
  await authorApi.call('PUT', `/admin/blog/${id}/working-copy?locale=de&expectedUpdatedAt=${String(version)}`, {
    slug: 'offline',
    title: 'Aus der Kopie',
    body: [],
  })

  await signIn(page, ADMIN)
  await page.goto(`/admin/blog/${id}?locale=de`)
  await expect(page.getByRole('textbox', { name: 'Titel', exact: true })).toHaveValue('Aus der Kopie')
  await transition(admin, 'unpublish')

  await page.getByRole('button', { name: 'Veröffentlichen: Arbeitskopie' }).click()
  const dialog = page.getByRole('dialog')
  await expect(
    dialog.getByText(
      'Der Eintrag ist inzwischen offline; die Arbeitskopie wird als normaler Stand gespeichert und nicht veröffentlicht.',
    ),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Zur Prüfung einreichen', includeHidden: true })).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Zurückziehen', includeHidden: true })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Im Eintrag speichern' }).click()
  await expect(dialog).toBeHidden()

  const stored = await admin.call('GET', `/admin/blog/${id}?locale=de`)
  expect(isRecord(stored) ? stored.title : null).toBe('Aus der Kopie')
  expect(isRecord(stored) ? stored.status : null).not.toBe('published')
  const copy = await admin.raw('GET', `/admin/blog/${id}/working-copy?locale=de`)
  expect(copy.status === 404 || copy.text === 'null' || copy.text === '{}').toBe(true)
})

const path = (response: { url: () => string }): string => new URL(response.url()).pathname

const row = async (api: Api, path_: string): Promise<Record<string, unknown>> => {
  const body = await api.call('GET', path_)
  return isRecord(body) ? body : {}
}

test('taking a page offline saves the input into the working copy, which is loaded again only on request', async ({
  page,
}) => {
  const admin = await new Api(SERVER_URL).login(ADMIN.username, ADMIN.password)
  const id = idOf(
    await admin.call('POST', '/pages', { locale: 'de', slug: 'wechsel', title: 'Entwurf', status: 'draft', body: [] }),
  )
  const stored = () => row(admin, `/admin/pages/${id}?locale=de`)
  const copied = async () => (await row(admin, `/admin/pages/${id}/working-copy?locale=de`)).snapshot
  await signIn(page, ADMIN)
  await page.goto(`/admin/pages/${id}?locale=de`)
  const title = page.getByRole('textbox', { name: 'Titel', exact: true })
  const refusals: string[] = []
  page.on('response', (response) => {
    if (response.status() === 409) refusals.push(path(response))
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const step = async (name: string) => {
    await button(name).click()
    const dialog = page.getByRole('dialog')
    if (await dialog.isVisible()) await dialog.getByRole('button', { name, exact: true }).click()
  }

  await step('Veröffentlichen')
  await expect(button('Gespeichert')).toBeVisible()
  await title.fill('Noch nicht gespeichert')
  await expect(button('Speichern: in die Arbeitskopie')).toBeVisible()
  await headerAction(page, 'Zurückziehen')
  const dialog = page.getByRole('dialog')
  await expect(
    dialog.getByText(
      'Ihre Änderungen werden in der Arbeitskopie gespeichert. Das Formular zeigt danach den Entwurf ohne sie.',
    ),
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Zurückziehen', exact: true }).click()
  await expect(title).toHaveValue('Entwurf')
  await expect(button('Laden: Arbeitskopie')).toBeVisible()
  expect(await stored()).toMatchObject({ status: 'draft', title: 'Entwurf' })
  expect(await copied()).toMatchObject({ title: 'Noch nicht gespeichert' })

  await page.reload()
  await button('Laden: Arbeitskopie').click()
  await expect(title).toHaveValue('Noch nicht gespeichert')
  await button('Speichern').click()
  await expect.poll(async () => (await stored()).title).toBe('Noch nicht gespeichert')
  await expect(button('Laden: Arbeitskopie')).toHaveCount(0)
  expect(refusals).toEqual([])
})

test('a workflow step out of the live state saves the input into the working copy, and a save without loading keeps it', async ({
  page,
}) => {
  const admin = await new Api(SERVER_URL).login(ADMIN.username, ADMIN.password)
  const author = { username: 'schritt-autor', password: 'schritt autor passphrase' }
  await admin.call('POST', '/users', { ...author, roles: ['editor'] })
  const authorApi = await new Api(SERVER_URL).login(author.username, author.password)
  const id = idOf(
    await admin.call('POST', '/blog', {
      locale: 'de',
      slug: 'schritt',
      title: 'Veröffentlicht',
      status: 'draft',
      body: [],
    }),
  )
  for (const [api, name] of [
    [authorApi, 'submit'],
    [admin, 'approve'],
  ] as const) {
    const version = await api.versionOf(`/blog/${id}?locale=de`)
    await api.call('POST', `/admin/blog/${id}/transitions/${name}?locale=de&expectedUpdatedAt=${String(version)}`, {})
  }
  await signIn(page, ADMIN)
  await page.goto(`/admin/blog/${id}?locale=de`)
  const title = page.getByRole('textbox', { name: 'Titel', exact: true })
  await title.fill('Ungespeichert')

  await headerAction(page, 'Zurückziehen')
  await page.getByRole('dialog').getByRole('button', { name: 'Zurückziehen', exact: true }).click()
  await expect(title).toHaveValue('Veröffentlicht')
  await expect(page.getByRole('button', { name: 'Laden: Arbeitskopie', exact: true })).toBeVisible()

  await title.fill('Daneben gespeichert')
  await page.getByRole('button', { name: 'Speichern', exact: true }).click()
  await expect.poll(async () => (await row(admin, `/admin/blog/${id}?locale=de`)).title).toBe('Daneben gespeichert')
  expect((await row(admin, `/admin/blog/${id}/working-copy?locale=de`)).snapshot).toMatchObject({
    title: 'Ungespeichert',
  })
  await expect(page.getByRole('button', { name: 'Laden: Arbeitskopie', exact: true })).toBeVisible()
})
