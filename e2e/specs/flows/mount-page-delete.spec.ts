import type { Locator } from '@playwright/test'
import { idOf, isRecord } from '../../support/api.ts'
import { violations } from '../../support/axe.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { restoreTrashed } from '../../support/trash.ts'

test.use({ storageState: ADMIN_STATE })

const LOCALES = ['de', 'en']

function withoutResolvedPaths(navigation: unknown): unknown {
  if (!Array.isArray(navigation)) return navigation
  return navigation.map((item: unknown) => {
    if (!isRecord(item) || !isRecord(item.link)) return item
    const { path: _path, ...link } = item.link
    return { ...item, link }
  })
}

async function expectReadable(dialog: Locator, pageId: string): Promise<void> {
  const text = (await dialog.innerText()).toLowerCase()
  expect(text).not.toContain(pageId)
  expect(text).not.toContain('still has')
  expect(text).not.toContain('mounted here')
  expect(text).not.toContain('conflict')
}

test('deleting a page a collection is mounted under names the settings and what loses its address, marks the loss in the lists and the settings, and a restore takes it back', async ({
  page,
  seed,
  adminApi,
}) => {
  const target = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'einbindung-ziel',
      title: 'Einbindung Ziel',
      status: 'published',
      body: [{ id: 'e1', type: 'prose', props: { body: '<p>Ziel</p>' } }],
    }),
  )
  const before = await Promise.all(LOCALES.map((locale) => adminApi.call('GET', `/settings?locale=${locale}`)))
  const mount = async (pageId: string): Promise<void> => {
    for (const [index, locale] of LOCALES.entries())
      await adminApi.write('PUT', '/settings', {
        locale,
        title: before[index]?.title,
        navigation: withoutResolvedPaths(before[index]?.navigation),
        mounts: { blog: pageId },
      })
  }
  try {
    await mount(target)
    await page.goto('/admin/pages?locale=de')
    await page.getByRole('button', { name: 'Liste', exact: true }).click()
    await page.getByRole('checkbox', { name: 'Einbindung Ziel auswählen' }).check()
    await page.getByRole('button', { name: 'Löschen', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '„Einbindung Ziel“ löschen?' })
    await expect(dialog.getByRole('link', { name: /Einstellungen · Eingebundene Sammlungen/ })).toBeVisible()
    await expectReadable(dialog, target)
    await expect(dialog.getByText('Hier eingebunden: Blog.')).toBeVisible()
    expect((await adminApi.raw('DELETE', `/pages/${target}`)).status).toBe(409)
    const deleted = page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' && new URL(response.url()).pathname === `/api/pages/${target}`,
    )
    await dialog
      .locator('.ui-dialog__footer')
      .getByRole('button', { name: /öschen/ })
      .click()
    expect((await deleted).status()).toBe(200)

    await page.goto('/admin/blog?locale=de')
    await expect(page.getByText('Seite darüber fehlt').first()).toBeVisible()
    expect(await violations(page)).toEqual([])
    await page.goto('/admin/system?tab=references')
    await expect(page.getByRole('link', { name: /Einstellungen/ }).first()).toBeVisible()

    await restoreTrashed(adminApi, target)
    await page.goto('/admin/blog?locale=de')
    await expect(page.locator('tbody tr').first()).toBeVisible()
    await expect(page.getByText('Seite darüber fehlt')).toHaveCount(0)
  } finally {
    await mount(seed.projects)
    await adminApi.raw('DELETE', `/pages/${target}`)
  }
})
