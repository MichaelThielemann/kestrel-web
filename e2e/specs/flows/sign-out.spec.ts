import type { Page } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { saveButton } from '../../support/editor.ts'
import { ADMIN, EDITOR } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { gradientPng } from '../../support/png.ts'

test.use({ storageState: { cookies: [], origins: [] } })

const question = (page: Page) => page.getByRole('dialog', { name: /^Änderungen an „.+“ verwerfen und abmelden\?$/ })
const discard = (page: Page) => question(page).getByRole('button', { name: 'Verwerfen und abmelden' })
const draftOffer = (page: Page) => page.getByText('Lokale Sicherung gefunden')

function signOutRequests(page: Page): () => number {
  let sent = 0
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/logout') sent += 1
  })
  return () => sent
}

async function signIn(page: Page, account: { username: string; password: string } = ADMIN): Promise<void> {
  await page.goto('/admin/login')
  await page.getByRole('textbox', { name: 'Benutzername' }).fill(account.username)
  await page.getByLabel('Passwort', { exact: true }).fill(account.password)
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page).not.toHaveURL(/\/admin\/login/)
}

async function chooseSignOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Konto' }).click()
  await page.getByRole('menuitem', { name: 'Abmelden' }).click()
}

async function expectStillSignedIn(page: Page, sent: () => number): Promise<void> {
  await expect(question(page)).toBeHidden()
  await expect(page).not.toHaveURL(/\/admin\/login/)
  expect(sent()).toBe(0)
  expect((await page.request.get('/api/me')).status()).toBe(200)
}

test('signing out with an unsaved entry asks first: keeping it leaves session and form, discarding signs out', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', { locale: 'de', slug: 'abmelden', title: 'Vorher', status: 'draft' }),
  )
  try {
    const sent = signOutRequests(page)
    await signIn(page)
    await page.goto(`/admin/pages/${id}?locale=de`)
    const title = page.getByRole('textbox', { name: 'Titel', exact: true })
    await expect(title).toHaveValue('Vorher')
    await title.fill('Noch nicht gespeichert')

    await chooseSignOut(page)
    await expect(question(page)).toHaveAccessibleName('Änderungen an „Noch nicht gespeichert“ verwerfen und abmelden?')
    expect(sent()).toBe(0)
    await question(page).getByRole('button', { name: 'Weiter bearbeiten' }).click()
    await expectStillSignedIn(page, sent)
    await expect(title).toHaveValue('Noch nicht gespeichert')
    await expect(page.getByRole('button', { name: 'Konto' })).toBeFocused()

    const written = page.waitForResponse(
      (response) => response.request().method() === 'PATCH' && new URL(response.url()).pathname === `/api/pages/${id}`,
    )
    await saveButton(page).click()
    expect((await written).status()).toBe(200)

    await title.fill('Verworfen')
    await chooseSignOut(page)
    await discard(page).click()
    await expect(page).toHaveURL(/\/admin\/login/)
    expect(sent()).toBe(1)
    expect((await adminApi.call('GET', `/admin/pages/${id}?locale=de`)).title).toBe('Noch nicht gespeichert')

    await signIn(page)
    await page.goto(`/admin/pages/${id}?locale=de`)
    await expect(title).toHaveValue('Noch nicht gespeichert')
    await expect(draftOffer(page)).toBeVisible()
    await chooseSignOut(page)
    await expect(page).toHaveURL(/\/admin\/login/)

    await signIn(page, EDITOR)
    await page.goto(`/admin/pages/${id}?locale=de`)
    await expect(title).toHaveValue('Noch nicht gespeichert')
    await expect(draftOffer(page)).toHaveCount(0)
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('signing out with an unsaved setting asks first, and without changes it does not ask', async ({ page }) => {
  const sent = signOutRequests(page)
  await signIn(page)
  await page.goto('/admin/settings?locale=de')
  const title = page.getByRole('textbox', { name: 'Website-Titel' })
  await expect(title).toHaveValue('Kestrel Beispiel')
  await title.fill('Noch nicht gespeichert')

  await chooseSignOut(page)
  await expect(question(page)).toBeVisible()
  expect(sent()).toBe(0)
  await question(page).getByRole('button', { name: 'Weiter bearbeiten' }).click()
  await expectStillSignedIn(page, sent)
  await expect(title).toHaveValue('Noch nicht gespeichert')

  await chooseSignOut(page)
  await discard(page).click()
  await expect(page).toHaveURL(/\/admin\/login/)
  expect(sent()).toBe(1)

  await signIn(page)
  await page.goto('/admin/settings?locale=de')
  await expect(title).toHaveValue('Kestrel Beispiel')
  await chooseSignOut(page)
  await expect(page).toHaveURL(/\/admin\/login/)
  expect(sent()).toBe(2)
})

test('signing out with unsaved file details in the media library asks first', async ({ page, adminApi }) => {
  const name = 'abmelden-beschreibung.png'
  const id = idOf(await adminApi.upload(name, gradientPng(320, 200, [40, 90, 160], [220, 160, 60])))
  try {
    const sent = signOutRequests(page)
    await signIn(page)
    await page.goto('/admin/media')
    await page.getByRole('button', { name }).first().click()
    const alt = page
      .getByRole('complementary', { name: 'Dateidetails' })
      .getByRole('textbox', { name: 'Alternativtext', exact: true })
    await alt.fill('Noch nicht gespeichert')

    await chooseSignOut(page)
    await expect(question(page)).toHaveAccessibleName(`Änderungen an „${name}“ verwerfen und abmelden?`)
    expect(sent()).toBe(0)
    await question(page).getByRole('button', { name: 'Weiter bearbeiten' }).click()
    await expectStillSignedIn(page, sent)
    await expect(alt).toHaveValue('Noch nicht gespeichert')

    await chooseSignOut(page)
    await discard(page).click()
    await expect(page).toHaveURL(/\/admin\/login/)
    expect(sent()).toBe(1)
  } finally {
    await adminApi.raw('DELETE', `/media/${id}`)
  }
})
