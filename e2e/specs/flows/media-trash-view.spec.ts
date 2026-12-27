import { idOf } from '../../support/api.ts'
import { violations } from '../../support/axe.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { blankPng } from '../../support/png.ts'

test.use({ storageState: ADMIN_STATE })

test('a media trash with more files than fit keeps the way back, the actions, the column head and the pager in view', async ({
  page,
  adminApi,
}) => {
  const ids: string[] = []
  try {
    for (let n = 1; n <= 44; n += 1) ids.push(idOf(await adminApi.upload(`trash-many-${n}.png`, blankPng(20, 20))))
    await adminApi.call('POST', '/media/trash', { ids })

    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 700, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport)
      await page.goto('/admin/media?trash=1')
      const last = page.getByRole('checkbox', { name: /^trash-many-\d+\.png auswählen$/ }).last()
      await last.check()
      await expect(last).toBeInViewport()
      await expect(page.getByRole('heading', { name: 'Papierkorb' })).toBeInViewport({ ratio: 1 })
      await expect(page.getByRole('button', { name: 'Wiederherstellen', exact: true })).toBeInViewport({ ratio: 1 })
      await expect(page.getByRole('checkbox', { name: 'Alle auf dieser Seite auswählen' })).toBeInViewport({ ratio: 1 })
      await expect(page.locator('.list__pager')).toBeInViewport({ ratio: 1 })
    }
  } finally {
    if (ids.length > 0) await adminApi.call('POST', '/media/trash/purge', { ids })
  }
})

test('a final delete from the trash names what uses a file and deletes it with the others, while emptying the trash leaves it and offers it', async ({
  page,
  adminApi,
}) => {
  const ids: string[] = []
  for (const n of [1, 2, 3]) ids.push(idOf(await adminApi.upload(`trash-used-${n}.png`, blankPng(20, 20))))
  await adminApi.call('POST', '/pages', {
    locale: 'de',
    slug: 'papierkorb-bild',
    title: 'Bild im Papierkorb',
    status: 'draft',
    body: [{ id: 'b1', type: 'image', props: { image: ids[1], alt: 'Ein Bild' } }],
  })
  await adminApi.call('POST', '/media/trash', { ids })

  await page.goto('/admin/media?trash=1')
  for (const n of [1, 2, 3]) await page.getByRole('checkbox', { name: `trash-used-${n}.png auswählen` }).check()
  await page.getByRole('toolbar').getByRole('button', { name: 'Endgültig löschen' }).click()
  const dialog = page.getByRole('dialog', { name: '3 Dateien endgültig löschen?' })
  await expect(dialog.getByRole('link', { name: 'Bild im Papierkorb' })).toBeVisible()
  expect(await violations(page)).toEqual([])

  await dialog.getByRole('button', { name: 'Abbrechen' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'trash-used-2.png' })).toContainText('Wird verwendet')

  await page.getByRole('button', { name: 'Papierkorb leeren' }).click()
  await page.getByRole('dialog', { name: 'Papierkorb leeren?' }).locator('[data-test=remove-confirm]').click()
  const left = page.getByRole('dialog', { name: 'Nicht alles gelöscht' })
  await expect(left).toContainText('Eine Datei wird noch verwendet und wurde nicht gelöscht.')
  expect(await violations(page)).toEqual([])
  const purge = page.waitForRequest(
    (request) => request.method() === 'POST' && new URL(request.url()).pathname === '/api/media/trash/purge',
  )
  await left.locator('[data-test=remove-again]').click()
  const again = page.getByRole('dialog', { name: '„trash-used-2.png“ endgültig löschen?' })
  await expect(again.getByRole('link', { name: 'Bild im Papierkorb' })).toBeVisible()
  await again.locator('[data-test=remove-confirm]').click()
  expect((await purge).postDataJSON()).toEqual({ ids: [ids[1]], breakReferences: { [ids[1] ?? '']: 1 } })
  await expect(page.getByRole('checkbox', { name: /^trash-used-\d\.png auswählen$/ })).toHaveCount(0)
})
