import { idOf } from '../../support/api.ts'
import { save } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const block = (text: string) => [{ id: 'u1', type: 'prose', props: { body: `<p>${text}</p>` } }]

test('a translation shows its source, is marked out of date when the source changes, and is confirmed or saved up to date', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'quelle',
      title: 'Deutsche Quelle',
      status: 'draft',
      body: block('Deutscher Text'),
    }),
  )
  try {
    await adminApi.write('PATCH', `/pages/${id}?locale=en`, {
      slug: 'source',
      title: 'English source',
      status: 'draft',
      body: block('English text'),
    })
    const fresh = await adminApi.call('GET', `/admin/translations/of/pages/${id}`)
    expect(fresh).toMatchObject({ source: 'de', locales: { en: { translated: true, stale: false } } })

    await adminApi.write('PATCH', `/pages/${id}?locale=de`, { title: 'Deutsche Quelle neu' })
    expect(await adminApi.call('GET', `/admin/translations/of/pages/${id}`)).toMatchObject({
      locales: { en: { stale: true } },
    })

    const updatedAtBefore = (await adminApi.call('GET', `/admin/pages/${id}?locale=en`)).updatedAt
    await page.goto(`/admin/pages/${id}?locale=en`)
    await expect(page.getByText('Quelle (DE) inzwischen geändert. Die Übersetzung prüfen.')).toBeVisible()
    await expect(page.locator('.locale-bar__stale-text')).toHaveCount(1)

    await page.getByText('Quelle (DE)', { exact: true }).first().click()
    await expect(page.locator('.field-source__text', { hasText: 'Deutsche Quelle neu' })).toBeVisible()
    await page.getByRole('button', { name: 'Quelle übernehmen (ersetzt „Titel“)' }).click()
    await expect(page.getByRole('textbox', { name: 'Titel', exact: true })).toHaveValue('Deutsche Quelle neu')

    await expect(page.getByRole('button', { name: 'Als aktuell markieren' })).toBeDisabled()
    await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('English source')
    await page.getByRole('button', { name: 'Als aktuell markieren' }).click()
    await expect(page.getByText('Quelle (DE) inzwischen geändert. Die Übersetzung prüfen.')).toBeHidden()
    expect(await adminApi.call('GET', `/admin/translations/of/pages/${id}`)).toMatchObject({
      locales: { en: { stale: false } },
    })
    expect((await adminApi.call('GET', `/admin/pages/${id}?locale=en`)).updatedAt).toBe(updatedAtBefore)
    expect((await adminApi.call('GET', `/admin/pages/${id}?locale=en`)).title).toBe('English source')

    await adminApi.write('PATCH', `/pages/${id}?locale=de`, { status: 'finished' })
    expect(await adminApi.call('GET', `/admin/translations/of/pages/${id}`)).toMatchObject({
      locales: { en: { stale: false } },
    })

    await adminApi.write('PATCH', `/pages/${id}?locale=de`, { title: 'Deutsche Quelle noch einmal' })
    await page.goto('/admin/pages?locale=en')
    await expect(page.getByRole('row', { name: /English source/ }).getByText('Veraltet', { exact: true })).toBeVisible()

    await page.goto(`/admin/pages/${id}?locale=en`)
    await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('English source revised')
    await save(page)
    await expect(page.getByText('Quelle (DE) inzwischen geändert. Die Übersetzung prüfen.')).toBeHidden()
    expect(await adminApi.call('GET', `/admin/translations/of/pages/${id}`)).toMatchObject({
      locales: { en: { stale: false } },
    })
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})
