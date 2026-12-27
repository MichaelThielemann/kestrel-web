import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: { cookies: [], origins: [] } })

const PASSWORD = 'session owner passphrase'

async function bearer(request: import('@playwright/test').APIRequestContext, username: string): Promise<string> {
  const login = await request.post('/api/login', {
    data: { username, password: PASSWORD },
    headers: { 'sec-fetch-site': 'same-origin' },
  })
  expect(login.status()).toBe(200)
  const body: unknown = await login.json()
  const token: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, 'token') : undefined
  if (typeof token !== 'string') throw new Error('login answered no token')
  return token
}

test('an account lists its sessions, ends one, ends the others and signs itself out', async ({
  page,
  freshAdminApi,
  playwright,
  baseURL,
}) => {
  await freshAdminApi.call('POST', '/users', { username: 'session-owner', password: PASSWORD, roles: ['editor'] })
  await freshAdminApi.call('POST', '/users', { username: 'session-other', password: PASSWORD, roles: ['editor'] })
  const api = await playwright.request.newContext({ baseURL })
  const otherToken = await bearer(api, 'session-other')
  const otherList: unknown = await (
    await api.get('/api/me/sessions', { headers: { authorization: `Bearer ${otherToken}` } })
  ).json()
  const first: unknown = Array.isArray(otherList) ? otherList[0] : undefined
  const otherId = typeof first === 'object' && first !== null ? String(Reflect.get(first, 'id')) : ''

  await page.goto('/admin/login')
  await page.getByRole('textbox', { name: 'Benutzername' }).fill('session-owner')
  await page.getByLabel('Passwort', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page.getByRole('button', { name: 'Konto' })).toBeVisible()
  const second = await bearer(api, 'session-owner')
  const third = await bearer(api, 'session-owner')

  await page.getByRole('button', { name: 'Konto' }).click()
  await page.getByRole('menuitem', { name: 'Aktive Sitzungen' }).click()
  const dialog = page.getByRole('dialog', { name: 'Aktive Sitzungen' })
  await expect(dialog.locator('.sessions__item')).toHaveCount(3)
  await expect(dialog.locator('[data-test=session-current]')).toHaveCount(1)

  const foreign = await api.delete(`/api/me/sessions/${otherId}`, { headers: { authorization: `Bearer ${second}` } })
  expect(foreign.status()).toBe(404)
  expect((await api.get('/api/me', { headers: { authorization: `Bearer ${otherToken}` } })).status()).toBe(200)

  await dialog
    .locator('.sessions__item:not([data-current])')
    .first()
    .getByRole('button', { name: /^Beenden: Sitzung vom / })
    .click()
  await page
    .getByRole('dialog', { name: 'Diese Sitzung beenden?' })
    .getByRole('button', { name: 'Beenden', exact: true })
    .click()
  await expect(dialog.locator('.sessions__item')).toHaveCount(2)
  const statuses = await Promise.all(
    [second, third].map(async (token) =>
      (await api.get('/api/me', { headers: { authorization: `Bearer ${token}` } })).status(),
    ),
  )
  expect(statuses.sort()).toEqual([200, 401])

  await dialog.getByRole('button', { name: 'Alle anderen beenden' }).click()
  await page
    .getByRole('dialog', { name: 'Alle anderen Sitzungen beenden?' })
    .getByRole('button', { name: 'Alle anderen beenden' })
    .click()
  await expect(dialog.locator('.sessions__item')).toHaveCount(1)
  await expect(dialog.getByText('Es sind keine weiteren Sitzungen aktiv.')).toBeVisible()
  expect((await api.get('/api/me', { headers: { authorization: `Bearer ${otherToken}` } })).status()).toBe(200)

  await dialog.getByRole('button', { name: 'Abmelden' }).click()
  const warning = page.getByRole('dialog', { name: 'Von dieser Sitzung abmelden?' })
  await expect(warning.getByText('Wenn Sie sie beenden, werden Sie sofort abgemeldet.')).toBeVisible()
  await warning.getByRole('button', { name: 'Abmelden' }).click()
  await expect(page).toHaveURL(/\/admin\/login/)
  await api.dispose()
})
