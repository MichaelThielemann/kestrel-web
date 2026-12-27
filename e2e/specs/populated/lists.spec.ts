import { join } from 'node:path'
import { Api } from '../../support/api.ts'
import { ADMIN, EXTRA_PORTS, WORK_DIR } from '../../support/env.ts'
import { startExtraServer, type ExtraServer } from '../../support/extra-server.ts'
import { expect, test } from '../../support/fixtures.ts'
import { chooseOption } from '../../support/select.ts'
import {
  NEEDLE_FILE,
  NEEDLE_PAGE,
  POPULATED_MEDIA,
  POPULATED_PAGES,
  seedPopulated,
} from '../../support/populated-seed.ts'

const URL = `http://127.0.0.1:${EXTRA_PORTS.populated}`
let server: ExtraServer | undefined
let token = ''

test.describe.configure({ mode: 'serial' })
test.use({ baseURL: URL, storageState: { cookies: [], origins: [] } })

test.beforeAll(async () => {
  server = await startExtraServer(EXTRA_PORTS.populated, join(WORK_DIR, 'populated'))
  const admin = await new Api(URL).login(ADMIN.username, ADMIN.password)
  await seedPopulated(admin)
  token = admin.token ?? ''
})

test.afterAll(async () => {
  await server?.stop()
  server = undefined
})

test.beforeEach(async ({ context }) => {
  await context.addCookies([
    {
      name: '__Host-kestrel_token',
      value: token,
      domain: '127.0.0.1',
      path: '/',
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
    },
  ])
})

test('the page list shows one page of rows, pages through the rest and reads a longer page size', async ({ page }) => {
  await page.goto('/admin/pages?locale=de')
  await page.getByRole('button', { name: 'Liste', exact: true }).click()
  const total = POPULATED_PAGES + 1
  await expect(page.getByText(`Seite 1 von 3 · ${total} gesamt`)).toBeVisible()
  await expect(page.getByRole('row')).toHaveCount(26)
  await expect(page.getByRole('row', { name: new RegExp(NEEDLE_PAGE) })).toHaveCount(0)
  await page.getByRole('button', { name: 'Weiter' }).click()
  await expect(page.getByText(`Seite 2 von 3 · ${total} gesamt`)).toBeVisible()
  await expect(page).toHaveURL(/page=2/)
  await page.getByRole('button', { name: 'Weiter' }).click()
  await expect(page.getByRole('row')).toHaveCount(total - 50 + 1)
  await expect(page.getByRole('button', { name: 'Weiter' })).toBeDisabled()
  await page.getByRole('button', { name: 'Zurück' }).click()
  await expect(page.getByText(`Seite 2 von 3 · ${total} gesamt`)).toBeVisible()

  await chooseOption(page, page.getByRole('combobox', { name: 'Pro Seite' }), '100')
  await expect(page.getByRole('row')).toHaveCount(total + 1)
  await expect(page.getByRole('row', { name: new RegExp(NEEDLE_PAGE) })).toBeVisible()
  await expect(page.getByText(`Seite 1 von 1 · ${total} gesamt`)).toBeVisible()
})

test('a search in the page list finds a page on a later page and the matches of all pages', async ({ page }) => {
  await page.goto('/admin/pages?locale=de')
  await page.getByRole('button', { name: 'Liste', exact: true }).click()
  await page.getByRole('searchbox', { name: 'Suche' }).fill('Zebrastreifen')
  await expect(page.getByRole('row', { name: new RegExp(NEEDLE_PAGE) })).toBeVisible()
  await expect(page.getByRole('row')).toHaveCount(2)
  await expect(page.getByText('1 Treffer auf allen Seiten')).toBeVisible()
  await page.getByRole('searchbox', { name: 'Suche' }).fill('Fixture Seite 5')
  await expect(page.getByRole('row', { name: /Fixture Seite 50/ })).toBeVisible()
  await expect(page.getByText('10 Treffer auf allen Seiten')).toBeVisible()
})

test('the media library pages through more files than one page holds and finds a file on a later page', async ({
  page,
}) => {
  await page.goto('/admin/media')
  const total = POPULATED_MEDIA + 1
  await expect(page.getByText(`Seite 1 von 2 · ${total} gesamt`)).toBeVisible()
  await expect(page.getByRole('button', { name: new RegExp(NEEDLE_FILE) })).toHaveCount(0)
  await page.getByRole('button', { name: 'Weiter' }).click()
  await expect(page.getByText(`Seite 2 von 2 · ${total} gesamt`)).toBeVisible()
  await page.getByRole('button', { name: 'Zurück' }).click()
  await expect(page.getByText(`Seite 1 von 2 · ${total} gesamt`)).toBeVisible()
  await page.getByRole('searchbox').fill('Zebrastreifen')
  await expect(page.getByRole('button', { name: new RegExp(NEEDLE_FILE) })).toBeVisible()
  await expect(page.getByText('Seite 1 von 1 · 1 gesamt')).toBeVisible()
})
