import type { Page } from '@playwright/test'
import { idOf, type Api } from '../../support/api.ts'
import { violations } from '../../support/axe.ts'
import { dropJobs } from '../../support/bulk-jobs.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { blankPng } from '../../support/png.ts'

test.use({ storageState: ADMIN_STATE })

const COUNT = 22

async function uploadMany(api: Api, name: string, folder: string): Promise<string[]> {
  const ids: string[] = []
  for (let n = 0; n < COUNT; n += 1)
    ids.push(idOf(await api.upload(`${name}-${String(n).padStart(2, '0')}.png`, blankPng(20, 20), folder)))
  return ids
}

function writes(page: Page): string[] {
  const sent: string[] = []
  page.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (request.method() !== 'GET' && pathname.startsWith('/api/'))
      sent.push(`${request.method()} ${pathname.slice(4)}`)
  })
  return sent
}

test('moving more than 20 files starts one job that names the folder, and says which file stayed and why', async ({
  page,
  adminApi,
}) => {
  test.setTimeout(180_000)
  const ids = await uploadMany(adminApi, 'umzug', 'umzug')
  const blocking = idOf(await adminApi.upload('umzug-07.png', blankPng(24, 24), 'umzug/ziel'))
  try {
    const sent = writes(page)
    await page.goto('/admin/media?folder=umzug')
    const tiles = page.locator('[data-test^="file-"]')
    await expect(tiles).toHaveCount(COUNT)
    for (let n = 0; n < COUNT; n += 1)
      await page.getByRole('checkbox', { name: `umzug-${String(n).padStart(2, '0')}.png auswählen` }).check()
    await expect(page.getByRole('toolbar', { name: `${COUNT} ausgewählt` })).toBeVisible()
    await page.locator(`[data-test="file-${ids[0]}"]`).dragTo(page.locator('[data-test="folder-umzug/ziel"]'))

    const notice = page.locator('.bulk-notice')
    await expect(notice.getByText(`${COUNT - 1} Dateien nach „umzug/ziel“ verschoben, 1 mit Fehlern.`)).toBeVisible({
      timeout: 60_000,
    })
    expect(sent).toEqual(['POST /admin/media/bulk/move'])
    await expect(tiles).toHaveCount(1)

    await notice.getByRole('button', { name: 'Ergebnis ansehen' }).click()
    const result = page.getByRole('dialog', {
      name: `Dateien nach „umzug/ziel“ verschieben: 1 von ${COUNT} mit Fehlern`,
    })
    await expect(result.getByRole('link', { name: 'umzug-07.png' })).toHaveAttribute(
      'href',
      `/admin/media?file=${ids[7]}`,
    )
    await expect(result.getByText('Lösung:')).toBeVisible()
    expect(await violations(page)).toEqual([])
    await result.getByRole('link', { name: 'umzug-07.png' }).click()
    await expect(page.locator('.media-viewer')).toBeVisible()
  } finally {
    await dropJobs(adminApi)
    await adminApi.call('POST', '/media/trash', { ids: [...ids, blocking] })
    await adminApi.call('POST', '/media/trash/purge', { ids: [...ids, blocking] })
  }
})

test('deleting more than 20 files of the trash for good asks first and then goes on without the tab', async ({
  page,
  context,
  adminApi,
}) => {
  test.setTimeout(180_000)
  const ids = await uploadMany(adminApi, 'weg', 'weg')
  await adminApi.call('POST', '/media/trash', { ids })
  const sent = writes(page)
  await page.goto('/admin/media?trash=1')
  await expect(page.locator('#admin-main tbody tr').filter({ hasText: 'weg-' })).toHaveCount(COUNT)
  for (let n = 0; n < COUNT; n += 1)
    await page.getByRole('checkbox', { name: `weg-${String(n).padStart(2, '0')}.png auswählen` }).check()
  await page.getByRole('button', { name: 'Endgültig löschen', exact: true }).first().click()
  const question = page.getByRole('dialog')
  await expect(question.getByRole('button', { name: 'Abbrechen' })).toBeFocused()
  const started = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/admin/media/bulk/delete',
  )
  await question.getByRole('button', { name: `${COUNT} Dateien endgültig löschen` }).click()
  expect((await started).ok()).toBe(true)
  await page.close()
  expect(sent).toEqual(['POST /admin/media/bulk/delete'])

  await expect
    .poll(async () => (await adminApi.call('GET', '/media/trash?limit=100')).total, { timeout: 60_000 })
    .toBe(0)
  const back = await context.newPage()
  await back.goto('/admin/pages')
  await expect(back.locator('.ui-toasts').getByText(`${COUNT} Dateien endgültig gelöscht`)).toBeVisible()
  await expect(back.locator('.bulk-notice')).toHaveCount(0)
})
