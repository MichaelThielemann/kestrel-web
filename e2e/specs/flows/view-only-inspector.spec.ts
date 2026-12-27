import { idOf } from '../../support/api.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: { cookies: [], origins: [] } })

test('an account that may only read sees the visibility of a block as text and has nothing to change in the inspector', async ({
  page,
  adminApi,
  freshAdminApi,
}) => {
  await freshAdminApi.call('POST', '/users', {
    username: 'reader-only',
    password: 'reader only passphrase',
    roles: ['viewer'],
  })
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'nur-lesen',
      title: 'Nur lesen',
      status: 'draft',
      body: [
        { id: 'a1', type: 'hero', props: { heading: 'Sichtbar' } },
        { id: 'a2', type: 'hero', hidden: true, props: { heading: 'Versteckt' } },
      ],
    }),
  )
  try {
    await page.goto('/admin/login')
    await page.getByRole('textbox', { name: 'Benutzername' }).fill('reader-only')
    await page.getByLabel('Passwort', { exact: true }).fill('reader only passphrase')
    await page.getByRole('button', { name: 'Anmelden' }).click()
    await expect(page).not.toHaveURL(/\/admin\/login/)
    await page.goto(`/admin/pages/${id}?locale=de`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    await page.locator('[data-block-id="a2"] .block-tree__node-label').first().click()
    await expect(page.getByText('Ausgeblendet').first()).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Auf Website sichtbar' })).toHaveValue('Aus')
    await expect(page.getByRole('button', { name: 'Block ausblenden' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Löschen', includeHidden: true })).toHaveCount(0)
    await expect(page.getByRole('textbox', { name: 'Überschrift' })).toHaveAttribute('readonly', '')
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})
