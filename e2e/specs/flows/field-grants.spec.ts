import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { Api, idOf, isRecord } from '../../support/api.ts'
import { save, saveButton } from '../../support/editor.ts'
import { ADMIN, EXTRA_PORTS, WORK_DIR } from '../../support/env.ts'
import { startExtraServer, type ExtraServer } from '../../support/extra-server.ts'
import { expect, test } from '../../support/fixtures.ts'
import { headerAction } from '../../support/header.ts'
import { gradientPng } from '../../support/png.ts'

const SERVER_URL = `http://127.0.0.1:${EXTRA_PORTS.fieldGrants}`
const CONTRIBUTOR = { username: 'contributor', password: 'contributor-passphrase' }
const PROOFREADER = { username: 'proofreader', password: 'proofreader-passphrase' }
const HIDDEN = { accent: '#aa3366', seo: { title: 'Titel für Suchmaschinen' } }
let server: ExtraServer | undefined
let admin: Api

test.use({ baseURL: SERVER_URL, storageState: { cookies: [], origins: [] } })

test.beforeAll(async () => {
  server = await startExtraServer(EXTRA_PORTS.fieldGrants, join(WORK_DIR, 'field-grants'), {
    KESTREL_PLAYGROUND_FIELD_GRANTS: '1',
    KESTREL_PLAYGROUND_WORKFLOW: '1',
    KESTREL_PLAYGROUND_WORKING_COPY: '1',
  })
  admin = await new Api(SERVER_URL).login(ADMIN.username, ADMIN.password)
  await admin.call('POST', '/users', { ...CONTRIBUTOR, roles: ['contributor'] })
  await admin.call('POST', '/users', { ...PROOFREADER, roles: ['proofreader'] })
})

test.afterAll(async () => {
  await server?.stop()
  server = undefined
})

async function signIn(page: Page, { username, password }: typeof CONTRIBUTOR) {
  await page.goto('/admin')
  await page.getByRole('textbox', { name: 'Benutzername' }).fill(username)
  await page.getByLabel('Passwort', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible()
}

test.beforeEach(({ page }) => signIn(page, CONTRIBUTOR))

const stored = (id: string) => admin.call('GET', `/admin/pages/${id}?locale=de`)
const title = (page: Page) => page.getByRole('textbox', { name: 'Titel', exact: true })

test('saving and restoring a page leaves the fields the account does not see as they are', async ({ page }) => {
  const id = idOf(
    await admin.call('POST', '/pages', {
      locale: 'de',
      slug: 'anteilig',
      title: 'Erste Fassung',
      status: 'draft',
      body: [],
      ...HIDDEN,
    }),
  )
  await page.goto(`/admin/pages/${id}?locale=de`)
  await expect(title(page)).toHaveValue('Erste Fassung')
  await expect(page.getByText('Akzentfarbe')).toHaveCount(0)
  await expect(page.getByText(HIDDEN.seo.title)).toHaveCount(0)

  await title(page).fill('Zweite Fassung')
  const sent: unknown = (await save(page)).request().postDataJSON()
  for (const field of Object.keys(HIDDEN)) expect(sent).not.toHaveProperty(field)
  expect(await stored(id)).toMatchObject({ title: 'Zweite Fassung', ...HIDDEN })

  await admin.write('PATCH', `/pages/${id}`, { locale: 'de', accent: '#113355' })
  await page.reload()
  await headerAction(page, 'Versionen')
  const history = page.getByRole('dialog', { name: 'Versionen' })
  await history.getByRole('listbox', { name: 'Versionen, neueste zuerst' }).getByRole('option').last().click()
  await expect(
    history.getByText('Felder, die dieses Konto nicht sieht, fehlen in der Version und im Vergleich.'),
  ).toBeVisible()
  await history.getByRole('button', { name: 'Wiederherstellen', exact: true }).click()
  const question = page.getByRole('dialog', { name: 'Diese Version wiederherstellen?' })
  await expect(question).toContainText('Felder, die dieses Konto nicht sieht, bleiben unverändert.')
  await question.getByRole('button', { name: 'Wiederherstellen', exact: true }).click()
  await expect(question).toBeHidden()
  await expect.poll(() => stored(id)).toMatchObject({ title: 'Erste Fassung', seo: HIDDEN.seo, accent: '#113355' })
})

test('a post whose title the account does not see cannot be created, and says why it is not published', async ({
  page,
}) => {
  const id = idOf(
    await admin.call('POST', '/blog', { locale: 'de', slug: 'ohne-titel', title: '', status: 'draft', body: [] }),
  )
  await page.goto('/admin/blog?locale=de')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.locator('.list-table tbody tr')).toHaveCount(1)
  await expect(page.locator('.list-table').getByRole('columnheader', { name: 'Name' })).toBeVisible()
  await expect(page.locator('.list-table').getByRole('link', { name: 'ohne-titel', exact: true })).toBeVisible()
  await expect(page.locator('.list-table').getByText('Ohne Titel')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: /anlegen$/ }).or(page.getByRole('link', { name: /anlegen$/ })),
  ).toHaveCount(0)

  await page.goto(`/admin/blog/${id}?locale=de`)
  await expect(page.getByText('Ein Pflichtfeld ist leer, das dieses Konto nicht sieht.').first()).toContainText(
    'Lösung: Das Feld von einem Konto ausfüllen lassen, das alle Felder sieht.',
  )
})

test.describe('an account that sees every field but not when an entry was stored', () => {
  const CAUSE = 'Dieses Konto sieht nicht, wann zuletzt gespeichert wurde.'
  const FIX = 'Von einem Administrator das Feld „Geändert“ für die eigene Rolle freigeben lassen.'
  let writes: string[] = []

  test.beforeEach(async ({ page }) => {
    await page.context().clearCookies()
    await signIn(page, PROOFREADER)
    writes = []
    page.on('request', (request) => {
      if (
        ['PATCH', 'PUT', 'POST', 'DELETE'].includes(request.method()) &&
        /\/api\/(pages|blog|settings|admin\/(pages|blog)\/.*(transitions|bulk))/.test(request.url()) &&
        !request.url().endsWith('/presence')
      )
        writes.push(`${request.method()} ${request.url()}`)
    })
  })

  test.afterEach(() => {
    expect(writes).toEqual([])
  })

  test('is told so when the entry opens, not after typing', async ({ page }) => {
    const id = idOf(
      await admin.call('POST', '/pages', {
        locale: 'de',
        slug: 'ohne-stand',
        title: 'Ohne Stand',
        status: 'draft',
        body: [],
        ...HIDDEN,
      }),
    )
    await page.goto(`/admin/pages/${id}?locale=de`)
    await expect(title(page)).toHaveValue('Ohne Stand')
    await expect(page.getByText('Akzentfarbe').first()).toBeVisible()
    const notice = page.locator('.editor__view-only')
    await expect(notice).toContainText(`Nur Ansicht. ${CAUSE}`)
    await expect(notice).toContainText(`Lösung: ${FIX}`)
    await expect(title(page)).toHaveJSProperty('readOnly', true)
    await expect(saveButton(page)).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Veröffentlichen', exact: true })).toBeDisabled()
    await expect(page.locator('.record-actions').getByRole('button', { name: 'Löschen', exact: true })).toBeDisabled()

    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByRole('button', { name: 'Mehr Aktionen' }).click()
    expect(await page.getByRole('menuitem', { name: /^Veröffentlichen/ }).innerText()).toContain(`\nLösung: ${FIX}`)
    await expect(page.getByRole('menuitem', { name: 'Löschen', exact: true })).toBeDisabled()
    await expect(page.getByRole('menu').getByText(CAUSE)).toHaveCount(1)
    await expect(page.getByRole('menuitem', { name: /^Planen/ })).toHaveCount(0)

    const news = idOf(
      await admin.call('POST', '/pages', {
        locale: 'de',
        slug: 'aktuelles',
        title: 'Aktuelles',
        status: 'draft',
        body: [],
      }),
    )
    await admin.call(
      'POST',
      `/admin/pages/${news}/transitions/publish?locale=de&expectedUpdatedAt=${String(await admin.versionOf(`/pages/${news}?locale=de`))}`,
      {},
    )
    await admin.write('PUT', '/settings', { locale: 'de', title: 'Hafen', mounts: { blog: news } })
    await page.goto('/admin/system')
    await expect(page.locator('.editor__view-only')).toContainText(CAUSE)
    await expect(page.locator('.editor__view-only')).not.toContainText('Eintrag')
  })

  test('is told so in the versions before one is restored', async ({ page }) => {
    const id = idOf(
      await admin.call('POST', '/pages', {
        locale: 'de',
        slug: 'fassungen',
        title: 'Erste Fassung',
        status: 'draft',
        body: [],
      }),
    )
    await admin.write('PATCH', `/pages/${id}`, { locale: 'de', title: 'Zweite Fassung' })
    await page.goto(`/admin/pages/${id}?locale=de`)
    await headerAction(page, 'Versionen')
    const history = page.getByRole('dialog', { name: 'Versionen' })
    await history.getByRole('listbox', { name: 'Versionen, neueste zuerst' }).getByRole('option').last().click()
    await expect(history.getByText(CAUSE)).toBeVisible()
    await expect(history.getByText(FIX)).toBeVisible()
    await expect(history.getByRole('button', { name: 'Wiederherstellen', exact: true })).toBeDisabled()
  })

  test('cannot delete a page in the tree, which says why', async ({ page }) => {
    await admin.call('POST', '/pages', { locale: 'de', slug: 'im-baum', title: 'Im Baum', status: 'draft', body: [] })
    await page.goto('/admin/pages?locale=de')
    const button = page.getByRole('row', { name: /Im Baum/ }).getByRole('button', { name: 'Im Baum löschen' })
    await expect(button).toBeDisabled()
    await button.locator('..').hover()
    await expect(page.getByRole('tooltip').filter({ hasText: CAUSE }).first()).toContainText(FIX)
  })

  test('is told so in a list before anything is asked', async ({ page }) => {
    for (const slug of ['eins', 'zwei'])
      await admin.call('POST', '/blog', { locale: 'de', slug, title: `Beitrag ${slug}`, status: 'draft', body: [] })
    await page.goto('/admin/blog?locale=de')
    await expect(page.locator('.list-table').getByRole('columnheader', { name: 'Titel' })).toBeVisible()
    await expect(page.locator('.list-table').getByRole('columnheader', { name: 'Geändert' })).toHaveCount(0)
    for (const slug of ['eins', 'zwei'])
      await page
        .locator('.list-table tbody tr')
        .filter({ hasText: `Beitrag ${slug}` })
        .getByRole('checkbox')
        .check()
    const bar = page.locator('.ui-bulkbar')
    for (const name of ['Veröffentlichen', 'Löschen'])
      await expect(bar.getByRole('button', { name, exact: true })).toBeDisabled()
    await expect(bar.getByText(CAUSE)).toHaveCount(1)
    await expect(bar.getByText(FIX)).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'Beitrag eins löschen' })).toBeDisabled()
  })
})

test('the schema says that the version is hidden also where every field is seen', async () => {
  const schema = await (
    await new Api(SERVER_URL).login(PROOFREADER.username, PROOFREADER.password)
  ).call('GET', '/admin/schema')
  const collections = Array.isArray(schema.collections) ? schema.collections.filter(isRecord) : []
  for (const name of ['pages', 'blog', 'settings']) {
    const collection = collections.find((entry) => entry.name === name)
    expect(collection, name).toMatchObject({ versionHidden: true })
    expect(collection, name).not.toHaveProperty('partial')
  }
})

test('a file is uploaded, moved and described with the fields the account sees', async ({ page }) => {
  await page.goto('/admin/media')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Hochladen' }).click()
  await (
    await chooser
  ).setFiles({ name: 'teil.png', mimeType: 'image/png', buffer: gradientPng(300, 200, [10, 120, 200], [200, 10, 90]) })
  const dialog = page.getByRole('dialog', { name: 'Dateien hochladen' })
  await expect(dialog).toContainText('teil.png')
  await expect(dialog.getByText('Herkunft')).toHaveCount(0)
  const uploaded = page.waitForResponse(
    (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/media',
  )
  await dialog.getByRole('button', { name: '1 hochladen' }).click()
  const file: unknown = await (await uploaded).json()
  const id = isRecord(file) ? idOf(file) : ''

  await page.goto(`/admin/media?file=${id}`)
  await expect(page.getByLabel('Alternativtext').first()).toBeVisible()

  await page.goto('/admin/media')
  await page.getByRole('button', { name: 'Tabelle', exact: true }).click()
  await expect(page.locator('.media-table__row')).toContainText('teil.png')
  await expect(page.locator('.media-table__col-uploaded')).toHaveCount(0)

  await admin.call('POST', '/media/trash', { ids: [id] })
  await page.goto('/admin/media?trash=1')
  await expect(page.locator('.media-trash-table tbody tr')).toContainText('teil.png')
})

test('the accounts show their names alone, and a new one is created without a role', async ({ page }) => {
  await page.goto('/admin/system?tab=users')
  await expect(page.locator('.users__table tbody tr')).toHaveCount(3)
  await expect(page.locator('.users__table thead th')).toHaveText(['Benutzername', 'Aktionen'])
  await page.getByRole('button', { name: 'Benutzer anlegen' }).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Benutzername')).toBeVisible()
  await expect(dialog.getByText('Rollen')).toHaveCount(0)
})

test('the schema leaves out what the account does not see for a browser that sends its cookie alone, too', async ({
  page,
}) => {
  const cookie = (await page.context().cookies()).map(({ name, value }) => `${name}=${value}`).join('; ')
  const response = await fetch(`${SERVER_URL}/api/admin/schema`, { headers: { cookie } })
  const byCookie: unknown = await response.json()
  const contributor = await new Api(SERVER_URL).login(CONTRIBUTOR.username, CONTRIBUTOR.password)
  expect(byCookie).toEqual(await contributor.call('GET', '/admin/schema'))
  expect(JSON.stringify(byCookie)).not.toContain('Interne Telefonnummer')
})

test('an account with more rights can only be viewed, although the account list is shown in part', async ({ page }) => {
  await page.goto('/admin/system?tab=users')
  await page.getByRole('button', { name: `Aktionen für ${ADMIN.username}` }).click()
  await expect(page.getByRole('menuitem')).toHaveCount(1)
  await expect(page.getByRole('menuitem', { name: /^Ansehen/ })).toBeVisible()
})
