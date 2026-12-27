import { idOf } from '../../support/api.ts'
import { save, submitSave } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { chooseOption } from '../../support/select.ts'

test.use({ storageState: ADMIN_STATE })

test('saving a page on a path another page holds shows the conflict at the slug', async ({ page }) => {
  await page.goto('/admin/pages/new?locale=de')
  await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('Doppelt')
  const slug = page.getByRole('textbox', { name: 'Adresse' })
  await slug.fill('projekte')
  const response = await submitSave(page)
  expect(response.status()).toBe(409)
  await expect(slug).toHaveAttribute('aria-invalid', 'true')
  await expect(slug).toHaveAccessibleDescription(/\/projekte/)
  await expect(page).toHaveURL(/\/admin\/pages\/new/)
})

test('renaming a page answers its old path with a 301 to the new one', async ({ page, seed, visitor }) => {
  await page.goto(`/admin/pages/${seed.team}?locale=de`)
  const slug = page.getByRole('textbox', { name: 'Adresse' })
  await expect(slug).toHaveValue('team')
  await slug.fill('menschen')
  await save(page)

  const old = await visitor.get('/ueber-uns/team', { maxRedirects: 0 })
  expect(old.status()).toBe(301)
  expect(new URL(old.headers().location ?? '', 'http://127.0.0.1').pathname).toBe('/ueber-uns/menschen')
  expect((await visitor.get('/ueber-uns/menschen')).status()).toBe(200)
})

test('publishing a subpage in a locale where its parent has no slug is refused at the parent field', async ({
  page,
  adminApi,
}) => {
  const parent = idOf(
    await adminApi.call('POST', '/pages', { locale: 'de', slug: 'nur-deutsch', title: 'Nur Deutsch', status: 'draft' }),
  )
  const child = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'unterseite',
      title: 'Unterseite',
      status: 'published',
      parent,
    }),
  )
  await page.goto(`/admin/pages/${child}?locale=en`)
  await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('Subpage')
  await page.getByRole('textbox', { name: 'Adresse' }).fill('subpage')
  await chooseOption(page, page.getByRole('combobox', { name: 'Status' }), 'Veröffentlicht')
  const response = await submitSave(page)
  expect(response.status()).toBe(400)
  const field = page.getByRole('combobox', { name: 'Übergeordnete Seite' })
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await expect(field).toHaveAccessibleDescription(/Eine übergeordnete Seite hat in dieser Sprache keinen Adressteil\./)
  await expect(field).not.toHaveAccessibleDescription(/publishing/)
})
