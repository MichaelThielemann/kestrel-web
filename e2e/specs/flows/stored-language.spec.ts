import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { headerAction } from '../../support/header.ts'

test.use({ storageState: ADMIN_STATE })

test('a language saved without its address is there: nothing to take over, its own removal offered', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'ohne-adresse',
      title: 'Deutsche Seite',
      status: 'published',
    }),
  )
  try {
    await adminApi.write('PATCH', `/pages/${id}`, { locale: 'en', title: 'English page', status: 'draft' })
    expect(await adminApi.call('GET', `/admin/translations/of/pages/${id}`)).toMatchObject({
      locales: { en: { stored: true, translated: false } },
    })

    await page.goto(`/admin/pages/${id}?locale=en`)
    await expect(page.getByRole('textbox', { name: 'Titel', exact: true })).toHaveValue('English page')
    await expect(page.getByRole('textbox', { name: 'Adresse' })).toHaveValue('')

    await headerAction(page, 'Löschen')
    const dialog = page.getByRole('dialog', { name: /löschen\?$/i })
    await expect(dialog.getByRole('button', { name: 'Nur die Übersetzung EN löschen' })).toBeVisible()
    await dialog.getByRole('button', { name: 'Abbrechen' }).click()

    await expect(page.getByText('Noch nicht auf EN übersetzt.', { exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Aus DE übernehmen' })).toHaveCount(0)
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})
