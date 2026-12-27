import { join } from 'node:path'
import type { Page, Request } from '@playwright/test'
import { Api, idOf, isRecord, type Json } from '../../support/api.ts'
import { saveButton } from '../../support/editor.ts'
import { ADMIN, ADMIN_STATE, EXTRA_PORTS, WORK_DIR } from '../../support/env.ts'
import { startExtraServer, type ExtraServer } from '../../support/extra-server.ts'
import { expect, test } from '../../support/fixtures.ts'

const EXPORT_DEADLINE_MS = 30_000

interface Member {
  de: Json
  en: Json
}

async function member(api: Api, { de, en }: Member): Promise<string> {
  const id = idOf(await api.call('POST', '/team', { locale: 'de', name: 'Nora Beispiel', status: 'published', ...de }))
  await api.write('PATCH', `/team/${id}`, { locale: 'en', status: 'published', ...en })
  return id
}

async function crewPage(api: Api): Promise<string> {
  const list = { body: [{ id: 't1', type: 'team-list', props: { heading: 'Crew' } }], status: 'published' }
  const id = idOf(await api.call('POST', '/pages', { locale: 'de', slug: 'besatzung', title: 'Besatzung', ...list }))
  await api.write('PATCH', `/pages/${id}`, { locale: 'en', slug: 'crew', title: 'Crew', ...list })
  return id
}

async function crewText(page: Page): Promise<string> {
  await page.goto('/en/crew')
  const shown = page.locator('.block-team__member', { hasText: 'Nora Beispiel' })
  return (await shown.count()) === 1 ? shown.innerText() : ''
}

const stored = (api: Api, id: string, locale: string): Promise<Json> =>
  api.call('GET', `/admin/team/${id}?locale=${locale}`)

async function saved(page: Page, method: string, path: RegExp, press = () => saveButton(page).click()): Promise<Json> {
  const sent = page.waitForRequest(
    (request: Request) => request.method() === method && path.test(new URL(request.url()).pathname),
  )
  await press()
  const request = await sent
  expect((await request.response())?.status()).toBeLessThan(300)
  const body: unknown = request.postDataJSON()
  return isRecord(body) ? body : {}
}

test.describe('a text of a further language', () => {
  test.use({ storageState: ADMIN_STATE })

  test("that an editor empties shows nothing on the page, and one typed and deleted again keeps showing the default language's", async ({
    page,
    adminApi,
  }) => {
    const id = await member(adminApi, { de: { role: 'Planung', bio: '<p>Plant alles.</p>' }, en: { role: 'Planning' } })
    const pageId = await crewPage(adminApi)
    try {
      await expect.poll(() => crewText(page), { timeout: EXPORT_DEADLINE_MS }).toMatch(/Planning[^]*Plant alles\./)

      await page.goto(`/admin/team/${id}?locale=en`)
      const role = page.getByRole('textbox', { name: 'Funktion' })
      const bio = page.getByRole('textbox', { name: 'Über die Person' })
      await expect(role).toHaveValue('Planning')
      await bio.pressSequentially('Plans')
      await expect(saveButton(page)).toBeEnabled()
      for (let i = 0; i < 'Plans'.length; i++) await bio.press('Backspace')
      await expect(saveButton(page)).toBeDisabled()
      await role.fill('')
      expect(await saved(page, 'PATCH', new RegExp(`/team/${id}$`))).toEqual({ locale: 'en', role: '' })

      expect(await stored(adminApi, id, 'en')).toMatchObject({ role: '', bio: null })
      await expect
        .poll(() => crewText(page), { timeout: EXPORT_DEADLINE_MS })
        .toMatch(/^(?![^]*Plan(ning|ung))[^]*Plant alles\./)

      await page.goto(`/admin/team/${id}?locale=en`)
      await expect(role).toHaveAccessibleDescription(/zeigt die Website hier nichts\./)
      await expect(bio).toHaveAccessibleDescription(/zeigt die Website den Inhalt aus DE\./)
      await page.getByRole('button', { name: 'Auf der Website Inhalt aus DE zeigen: Funktion' }).click()
      await expect(role).toBeFocused()
      await expect(role).toHaveAccessibleDescription(/zeigt die Website den Inhalt aus DE\./)
      expect(await saved(page, 'PATCH', new RegExp(`/team/${id}$`))).toEqual({ locale: 'en', role: null })

      expect(await stored(adminApi, id, 'en')).toMatchObject({ role: null, bio: null })
      await expect.poll(() => crewText(page), { timeout: EXPORT_DEADLINE_MS }).toMatch(/Planung[^]*Plant alles\./)
    } finally {
      await adminApi.raw('DELETE', `/pages/${pageId}`)
      await adminApi.raw('DELETE', `/team/${id}`)
    }
  })
})

test.describe('a save that sends every field', () => {
  const url = `http://127.0.0.1:${EXTRA_PORTS.emptiedTexts}`
  let server: ExtraServer | undefined

  test.use({ baseURL: url, storageState: { cookies: [], origins: [] } })

  test.beforeAll(async () => {
    server = await startExtraServer(EXTRA_PORTS.emptiedTexts, join(WORK_DIR, 'emptied-texts'), {
      KESTREL_PLAYGROUND_WORKING_COPY: '1',
    })
  })

  test.afterAll(async () => {
    await server?.stop()
    server = undefined
  })

  test.beforeEach(async ({ page }) => {
    await page.goto('/admin')
    await page.getByRole('textbox', { name: 'Benutzername' }).fill(ADMIN.username)
    await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.password)
    await page.getByRole('button', { name: 'Anmelden' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible()
  })

  test('leaves a text never written in English to the default language: a working copy, saved and published', async ({
    page,
  }) => {
    const admin = await new Api(url).login(ADMIN.username, ADMIN.password)
    const id = await member(admin, { de: { role: 'Planung', bio: '<p>Plant alles.</p>' }, en: { role: 'Planning' } })
    await crewPage(admin)
    await expect.poll(() => crewText(page), { timeout: EXPORT_DEADLINE_MS }).toMatch(/Planning[^]*Plant alles\./)

    await page.goto(`/admin/team/${id}?locale=en`)
    await page.getByRole('textbox', { name: 'Funktion' }).fill('Planning and tools')
    expect(await saved(page, 'PUT', /\/working-copy$/)).toMatchObject({
      locale: 'en',
      role: 'Planning and tools',
      bio: null,
    })
    await saved(page, 'POST', /\/working-copy\/apply$/, () =>
      page.getByRole('button', { name: 'Veröffentlichen: Arbeitskopie' }).click(),
    )

    expect(await stored(admin, id, 'en')).toMatchObject({ role: 'Planning and tools', bio: null })
    await expect
      .poll(() => crewText(page), { timeout: EXPORT_DEADLINE_MS })
      .toMatch(/Planning and tools[^]*Plant alles\./)
  })

  test('leaves a text never written in English as it was stored: a single entry', async ({ page, visitor }) => {
    const admin = await new Api(url).login(ADMIN.username, ADMIN.password)
    await admin.write('PUT', '/settings', { locale: 'de', title: 'Werft', description: 'Boote aus Holz.', mounts: {} })
    await admin.write('PUT', '/settings', { locale: 'en', title: 'Shipyard', mounts: {} })
    const shown = async (): Promise<unknown> => (await visitor.get('/api/settings?locale=en')).json()
    expect(await shown()).toMatchObject({ title: 'Shipyard', description: null })

    await page.goto('/admin/system?tab=settings&locale=en')
    const title = page.getByRole('textbox', { name: 'Website-Titel' })
    await expect(title).toHaveValue('Shipyard')
    await title.fill('The shipyard')
    expect(await saved(page, 'PUT', /\/settings$/)).toMatchObject({
      locale: 'en',
      title: 'The shipyard',
      description: null,
    })
    expect(await shown()).toMatchObject({ title: 'The shipyard', description: null })
  })
})
