import type { Locator, Page } from '@playwright/test'
import { idOf, isRecord } from '../../support/api.ts'
import { violations } from '../../support/axe.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { blankPng } from '../../support/png.ts'

test.use({ storageState: ADMIN_STATE })

const NARROW = { width: 390, height: 844 }

async function withoutTrash(page: Page): Promise<void> {
  await page.route(/\/api\/admin\/schema(\?|$)/, async (route) => {
    const answer = await route.fetch()
    const schema: unknown = await answer.json()
    if (!isRecord(schema)) throw new Error('the admin schema is not an object')
    const { mediaTrash: _trash, ...rest } = schema
    await route.fulfill({ response: answer, json: rest })
  })
}

async function askDelete(page: Page, names: string[]): Promise<Locator> {
  await page.goto('/admin/media')
  for (const name of names) await page.getByRole('checkbox', { name: `${name} auswählen`, exact: true }).check()
  await page.getByRole('toolbar').getByRole('button', { name: 'Löschen', exact: true }).click()
  return page.getByRole('dialog')
}

test('a final delete of a folder names its files next to the choice, keeps them without the tick and takes them with it', async ({
  page,
  adminApi,
}) => {
  const kept: string[] = []
  for (const [name, folder] of [
    ['mappe-1.png', 'mappe'],
    ['mappe-2.png', 'mappe'],
    ['mappe-3.png', 'mappe/alt'],
  ] as const)
    kept.push(idOf(await adminApi.upload(name, blankPng(20, 20), folder)))
  const status = async (): Promise<number[]> =>
    Promise.all(kept.map(async (id) => (await adminApi.raw('GET', `/media/${id}`)).status))
  await withoutTrash(page)
  await page.setViewportSize(NARROW)

  const dialog = await askDelete(page, ['mappe'])
  const tick = dialog.getByRole('checkbox', { name: 'Auch den Inhalt des Ordners löschen (3 Dateien)' })
  await expect(tick).toBeInViewport({ ratio: 1 })
  await expect(tick).toHaveAccessibleDescription('Ohne Häkchen bleibt der Ordner mit seinem Inhalt erhalten.')
  const confirm = dialog.getByRole('button', { name: 'Endgültig löschen', exact: true })
  await expect(confirm).toBeDisabled()
  await expect(confirm).toHaveAccessibleDescription('Ohne Häkchen bleibt der Ordner mit seinem Inhalt erhalten.')
  await expect(dialog.getByText('Es wird geprüft')).toHaveCount(0)
  await confirm.focus()
  await page.keyboard.press('Enter')
  await expect(confirm).toBeFocused()
  expect(await violations(page)).toEqual([])
  expect(await status()).toEqual([200, 200, 200])

  await tick.check()
  await expect(confirm).toBeEnabled()
  kept.push(idOf(await adminApi.upload('mappe-4.png', blankPng(20, 20), 'mappe/alt')))
  await confirm.click()
  const changed = dialog.getByText('Nichts gelöscht. Der Inhalt des Ordners hat sich inzwischen geändert.')
  await expect(changed).toBeInViewport({ ratio: 1 })
  const again = dialog.getByRole('checkbox', { name: 'Auch den Inhalt des Ordners löschen (4 Dateien)' })
  await expect(again).not.toBeChecked()
  await expect(dialog.getByText('Zahlen prüfen, Häkchen erneut setzen und löschen.')).toBeInViewport({ ratio: 1 })
  await expect(dialog.getByRole('button', { name: 'Abbrechen' })).toBeFocused()
  expect(await violations(page)).toEqual([])
  expect(await status()).toEqual([200, 200, 200, 200])

  let read = (): void => {}
  const held = new Promise<void>((resolve) => {
    read = resolve
  })
  await page.route(/\/api\/media\?.*recursive=true/, async (route) => {
    await held
    await route.continue()
  })
  await again.check()
  await confirm.click()
  await expect(dialog.getByRole('status').filter({ hasText: 'Der Inhalt des Ordners wird gelesen' })).toHaveCount(1)
  await expect(changed).toHaveCount(0)
  expect(await violations(page)).toEqual([])
  expect(await status()).toEqual([200, 200, 200, 200])
  read()
  await expect(dialog).toBeHidden()
  expect(await status()).toEqual([404, 404, 404, 404])
})

test('without the tick a final delete counts and sends only files and empty folders, and a folder filled at the last moment stays without an error', async ({
  page,
  adminApi,
}) => {
  const loose = idOf(await adminApi.upload('lose.png', blankPng(20, 20)))
  const inside = idOf(await adminApi.upload('voll-1.png', blankPng(20, 20), 'voll'))
  for (const path of ['leer', 'spaet']) await adminApi.call('POST', '/media/folders', { path })
  const sent: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'DELETE') sent.push(new URL(request.url()).pathname.split('/').at(-1) ?? '')
  })
  await withoutTrash(page)

  const dialog = await askDelete(page, ['voll', 'leer', 'spaet', 'lose.png'])
  await expect(dialog.getByRole('heading', { name: '1 Datei und 2 Ordner endgültig löschen?' })).toBeVisible()
  const tick = dialog.getByRole('checkbox', { name: 'Auch den Inhalt des Ordners „voll“ löschen (1 Datei)' })
  await tick.check()
  await expect(dialog.getByRole('heading', { name: '1 Datei und 3 Ordner endgültig löschen?' })).toBeVisible()
  await tick.uncheck()
  const late: string[] = []
  await page.route('**/api/media/folders/spaet', async (route) => {
    late.push(idOf(await adminApi.upload('spaet-1.png', blankPng(20, 20), 'spaet')))
    await route.continue()
  })
  await dialog.getByRole('button', { name: '1 Datei und 2 Ordner endgültig löschen', exact: true }).click()

  await expect(dialog.getByRole('heading', { name: '2 von 4 gelöscht' })).toBeVisible()
  await expect(dialog.locator('.ui-alert')).toHaveCount(0)
  for (const name of ['voll', 'spaet'])
    await expect(dialog.locator('.media-removal-list__row').filter({ hasText: name })).toContainText('Behalten')
  expect(sent.sort()).toEqual([loose, 'leer', 'spaet'].sort())
  expect(late).toHaveLength(1)
  for (const id of [inside, ...late]) expect((await adminApi.raw('GET', `/media/${id}`)).status).toBe(200)
})

test('moving a folder to the trash says that its files go along, and they can be brought back', async ({
  page,
  adminApi,
}) => {
  const inside = [
    idOf(await adminApi.upload('ordner-1.png', blankPng(20, 20), 'ordner')),
    idOf(await adminApi.upload('ordner-2.png', blankPng(20, 20), 'ordner/tief')),
  ]
  await adminApi.call('POST', '/pages', {
    locale: 'de',
    slug: 'ordner-bild',
    title: 'Bild aus dem Ordner',
    status: 'draft',
    body: [{ id: 'b1', type: 'image', props: { image: inside[1], alt: 'Ein Bild' } }],
  })

  const dialog = await askDelete(page, ['ordner'])
  await expect(dialog.getByText('Der Inhalt des Ordners kommt mit in den Papierkorb (2 Dateien).')).toBeVisible()
  await expect(dialog.getByRole('link', { name: 'Bild aus dem Ordner' })).toBeVisible()
  expect(await violations(page)).toEqual([])
  await dialog.getByRole('button', { name: 'Löschen', exact: true }).click()
  const toast = page.locator('.ui-toasts').getByText('1 Ordner in den Papierkorb verschoben, dazu 2 Dateien daraus')
  await expect(toast).toBeVisible()
  expect((await adminApi.raw('GET', `/media/${inside[0]}`)).status).toBe(404)

  await page.locator('.ui-toasts').getByRole('button', { name: 'Rückgängig' }).click()
  await expect(page.getByRole('checkbox', { name: 'ordner auswählen', exact: true })).toBeVisible()
  for (const [n, folder] of ['ordner', 'ordner/tief'].entries())
    expect((await adminApi.call('GET', `/media/${inside[n]}`)).folder).toBe(folder)
})
