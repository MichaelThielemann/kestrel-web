import type { Locator, Page } from '@playwright/test'
import { idOf, isRecord, type Api } from '../../support/api.ts'
import { save, saveButton, submitSave } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { gradientPng } from '../../support/png.ts'

test.use({ storageState: ADMIN_STATE })

const LONGEST_NAME = 200
const note = (page: Page) => page.locator('.ui-note-line--info')

async function openNewUser(page: Page, api: Api): Promise<Locator> {
  await page.context().addCookies([
    {
      name: '__Host-kestrel_token',
      value: api.token ?? '',
      domain: '127.0.0.1',
      path: '/',
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
    },
  ])
  await page.goto('/admin/system?tab=users')
  await page.getByRole('button', { name: 'Benutzer anlegen' }).first().click()
  return page.getByRole('dialog')
}

async function removeAccount(api: Api, name: string): Promise<void> {
  const users = (await api.call('GET', '/users')).items
  const user: unknown = Array.isArray(users)
    ? users.find((one: unknown) => isRecord(one) && one.username === name)
    : undefined
  if (!isRecord(user)) throw new Error(`no account is stored as ${name}`)
  await api.call('DELETE', `/users/${idOf(user)}`, { reassignTo: null })
}

test('a user name loses the spaces around it with a note, and is stored as the field then shows it', async ({
  page,
  freshAdminApi,
}) => {
  const name = `rand-${Date.now()}`
  const dialog = await openNewUser(page, freshAdminApi)
  const field = dialog.getByLabel('Benutzername')
  await field.fill(`  ${name} `)
  await expect(note(page)).toHaveCount(0)
  await field.press('Tab')
  await expect(field).toHaveValue(name)
  await expect(dialog.getByText('Leerzeichen entfernt.').first()).toBeVisible()

  for (const secret of await dialog.locator('input[type="password"]').all()) await secret.fill('long-enough-phrase')
  await dialog.getByRole('button', { name: 'Anlegen' }).click()
  await expect(dialog).toBeHidden()
  await removeAccount(freshAdminApi, name)
})

test('a user name is refused at the field one character over the limit of the server, which refuses it too, and taken at it', async ({
  page,
  freshAdminApi,
}) => {
  const longest = `lang${Date.now()}`.padEnd(LONGEST_NAME, 'n')
  const refusal = await freshAdminApi.raw('POST', '/users', {
    username: `${longest}n`,
    password: 'long-enough-phrase',
    roles: [],
  })
  expect([refusal.status, refusal.body.details]).toEqual([
    400,
    expect.objectContaining({ reason: 'too-long', field: 'username', limit: LONGEST_NAME }),
  ])

  const dialog = await openNewUser(page, freshAdminApi)
  const field = dialog.getByLabel('Benutzername')
  for (const secret of await dialog.locator('input[type="password"]').all()) await secret.fill('long-enough-phrase')
  await field.fill(`${longest}n`)
  await expect(dialog.getByText('201 / 200')).toBeVisible()
  await expect(dialog.getByText('Der Benutzername ist länger als 200 Zeichen.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Anlegen' }).click()
  await expect(field).toBeFocused()
  await expect(field).toHaveValue(`${longest}n`)

  await field.fill(longest)
  await expect(dialog.getByText('200 / 200')).toBeVisible()
  const created = page.waitForResponse(
    (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/users',
  )
  await dialog.getByRole('button', { name: 'Anlegen' }).click()
  expect((await created).status()).toBeLessThan(300)
  await removeAccount(freshAdminApi, longest)
})

test('a redirect says at its row what the save corrected, and the form holds what is stored', async ({
  page,
  adminApi,
}) => {
  const from = `alt-${Date.now()}`
  await page.goto('/admin/system?tab=redirects')
  await page.getByRole('button', { name: 'Zeile hinzufügen' }).click()
  await page.getByRole('textbox', { name: 'Von' }).last().fill(` ${from}/ `)
  await page.getByRole('textbox', { name: 'Nach' }).last().fill('/team')
  await expect(page.getByRole('textbox', { name: 'Von' }).last()).toHaveValue(`/${from}`)
  const row = page.locator('.ui-repeater__row').last()
  await expect(row.getByText('Leerzeichen entfernt.').first()).toBeVisible()

  const response = await submitSave(page)
  expect(response.status()).toBe(200)
  await expect(saveButton(page)).toBeDisabled()
  expect(JSON.stringify(await adminApi.call('GET', '/redirects'))).toContain(`"/${from}"`)
  await adminApi.write('PUT', '/redirects', { rules: [] })
})

test('an entry says above its fields which text the server corrected, with a way to the field, and is not changed by it', async ({
  page,
  seed,
  adminApi,
}) => {
  await page.goto(`/admin/pages/${seed.news}?locale=de`)
  const title = page.getByRole('textbox', { name: 'Titel', exact: true })
  const before = await title.inputValue()
  await title.evaluate((input: HTMLInputElement, value) => {
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }, `${before} \u0000neu`)
  await save(page)

  const said = page.locator('[data-test="editor-corrected"]')
  await expect(said).toContainText('Nullzeichen entfernt, es lässt sich nicht speichern.')
  await said.getByRole('link', { name: 'Titel' }).click()
  await expect(title).toBeFocused()
  await expect(title).toHaveValue(`${before} neu`)
  expect((await adminApi.call('GET', `/pages/${seed.news}?locale=de`)).title).toBe(`${before} neu`)

  await title.fill(before)
  const sent = page.waitForRequest(
    (request) => request.method() === 'PATCH' && new URL(request.url()).pathname.startsWith('/api/pages/'),
  )
  await saveButton(page).click()
  expect((await sent).postData()).not.toContain('_corrected')
  await expect(said).toHaveCount(0)
})

test('an uploaded file whose name is too long shows the name it is stored under and says so, and a rename shows it before it is saved', async ({
  page,
  adminApi,
}) => {
  const stem = `u${Date.now()}`
  await page.goto('/admin/media')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Hochladen' }).first().click()
  await (
    await chooser
  ).setFiles({
    name: `${stem.padEnd(230, 'x')}.png`,
    mimeType: 'image/png',
    buffer: gradientPng(40, 30, [30, 160, 90], [160, 30, 90]),
  })
  const uploaded = page.waitForResponse(
    (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/media',
  )
  await page.getByRole('dialog', { name: 'Dateien hochladen' }).getByRole('button', { name: '1 hochladen' }).click()
  const body: unknown = await (await uploaded).json()
  const stored = isRecord(body) && typeof body.filename === 'string' ? body.filename : ''
  expect(stored.length).toBeLessThan(230)
  await expect(page.getByText('Name gekürzt, weil er zu lang war.').first()).toBeVisible()

  await page.goto(`/admin/media?q=${stem}`)
  await page
    .getByRole('button', { name: new RegExp(`^${stem}`) })
    .first()
    .click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Umbenennen' }).click()
  const dialog = page.getByRole('dialog', { name: 'Umbenennen' })
  const field = dialog.getByRole('textbox')
  await field.fill(`Фото ${stem}.png`)
  await field.press('Tab')
  await expect(field).toHaveValue(`Фото-${stem}.png`)
  await field.fill(`${'ф'.repeat(120)}.png`)
  await expect(dialog.getByText('244 / 200')).toBeVisible()
  await field.press('Tab')
  await expect(field).toHaveValue(`${'ф'.repeat(98)}.png`)
  await expect(dialog.getByText('200 / 200')).toBeVisible()
  await expect(
    dialog.getByText('Name gekürzt, weil er zu lang war. Buchstaben außerhalb von a–z brauchen mehr Platz.').first(),
  ).toBeVisible()
  await field.fill(`Mein Hafen ${stem}.png`)
  await field.press('Tab')
  await expect(field).toHaveValue(`Mein-Hafen-${stem}.png`)
  await expect(dialog.getByText('Zeichen ersetzt, die in Dateinamen nicht erlaubt sind.').first()).toBeVisible()
  await dialog.getByRole('button', { name: 'Umbenennen' }).click()
  await expect(dialog).toBeHidden()
  if (isRecord(body)) await adminApi.call('DELETE', `/media/${idOf(body)}`)
})
