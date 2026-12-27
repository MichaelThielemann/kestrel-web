import { readFileSync } from 'node:fs'
import { connect, type Socket } from 'node:net'
import type { Page } from '@playwright/test'
import { Api, idOf, isRecord } from '../../support/api.ts'
import { save } from '../../support/editor.ts'
import { ADMIN, ADMIN_STATE, BASE_URL, SERVER_LOG } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { blankPng, gradientPng } from '../../support/png.ts'
import { quiet } from '../../support/quiet.ts'

test.use({ storageState: ADMIN_STATE })

test('the type filter narrows the library to images or other files, and combines with the type a field fixes', async ({
  page,
  adminApi,
}) => {
  const imagePng = await adminApi.upload('gradient.png', gradientPng(300, 200, [10, 120, 200], [200, 10, 90]))
  idOf(imagePng)
  const form = new FormData()
  form.append('file', new Blob([new Uint8Array([1, 2, 3])], { type: 'application/pdf' }), 'sheet.pdf')
  await adminApi.call('POST', '/media', undefined, form)

  await page.goto('/admin/media')
  await expect(page.getByRole('button', { name: /gradient\.png/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /sheet\.pdf/ })).toBeVisible()

  await page.getByRole('button', { name: 'Filter', exact: true }).click()
  await page.getByRole('button', { name: 'Sonstige' }).click()
  await expect(page.getByRole('button', { name: /sheet\.pdf/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /gradient\.png/ })).toBeHidden()

  await page.getByRole('button', { name: 'Bilder' }).click()
  await expect(page.getByRole('button', { name: /gradient\.png/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /sheet\.pdf/ })).toBeHidden()
})

test('the media picker reopens in the folder the user last browsed', async ({ page, adminApi }) => {
  await adminApi.call('POST', '/media/folders', { path: 'kampagnen' })

  await page.goto('/admin/media')
  await page.getByRole('button', { name: 'kampagnen' }).click()
  await expect(page).toHaveURL(/folder=kampagnen/)

  await page.goto('/admin/pages/new?locale=de')
  await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('Ordnertest')
  await page.getByRole('button', { name: 'Block hinzufügen' }).click()
  await page.getByRole('searchbox', { name: 'Blöcke durchsuchen' }).fill('Bild')
  await page.getByRole('button', { name: 'Bild hinzufügen' }).click()
  await page.getByRole('region', { name: 'Block-Felder' }).getByRole('button', { name: 'Mediathek, Bild' }).click()
  const picker = page.getByRole('dialog', { name: 'Datei auswählen' })
  await expect(picker.getByRole('treeitem', { name: /^kampagnen/, selected: true })).toBeVisible()
})

test('an uploaded file in use goes to the trash only after a warning, can be deleted for good from there, stays when a request does not agree, and comes back on restore', async ({
  page,
  seed,
  adminApi,
}) => {
  await page.goto('/admin/media')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Hochladen' }).click()
  await (
    await chooser
  ).setFiles({ name: 'teaser.png', mimeType: 'image/png', buffer: gradientPng(800, 500, [200, 60, 60], [60, 60, 200]) })
  const uploaded = page.waitForResponse(
    (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/media',
  )
  await page.getByRole('dialog', { name: 'Dateien hochladen' }).getByRole('button', { name: '1 hochladen' }).click()
  const upload = await uploaded
  expect(upload.status()).toBeLessThan(300)
  const body: unknown = await upload.json()
  const id = isRecord(body) && typeof body.id === 'string' ? body.id : ''
  expect(id).not.toBe('')
  await expect(page.getByRole('button', { name: /^teaser\.png/ })).toBeVisible({ timeout: 30_000 })

  await page.goto(`/admin/pages/${seed.news}?locale=de`)
  await page.getByRole('button', { name: 'Mediathek, Share-Bild' }).click()
  const picker = page.getByRole('dialog', { name: 'Datei auswählen' })
  await picker.getByRole('button', { name: /^teaser\.png/ }).click()
  await picker.getByRole('button', { name: 'Verwenden', exact: true }).click()
  await expect(picker).toBeHidden()
  const saved = await save(page)
  expect(saved.request().method()).toBe('PATCH')
  expect((await adminApi.call('GET', `/pages/${seed.news}?locale=de`)).shareImage).toBe(id)

  await page.goto('/admin/media')
  await page.getByRole('button', { name: /^teaser\.png/ }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Löschen', exact: true }).click()
  const warning = page.getByRole('dialog', { name: '„teaser.png“ löschen?' })
  await expect(warning.getByText('Verwendet in')).toBeVisible()
  await expect(warning.getByRole('link', { name: 'Aktuelles' })).toBeVisible()
  await expect(warning.getByRole('button', { name: 'Abbrechen' })).toBeFocused()
  const trashed = page.waitForResponse(
    (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/media/trash',
  )
  await warning.getByRole('button', { name: 'Löschen', exact: true }).click()
  expect((await trashed).status()).toBe(200)
  await expect(page.getByRole('button', { name: /^teaser\.png/ })).toBeHidden()
  expect((await adminApi.raw('GET', `/media/${id}`)).status).toBe(404)
  expect((await adminApi.raw('DELETE', `/media/${id}`)).status).toBe(409)

  await page.getByRole('link', { name: /^Papierkorb \(\d+\)$/ }).click()
  await expect(page).toHaveURL(/trash=1/)
  await page.getByRole('checkbox', { name: 'teaser.png auswählen' }).check()
  await page.getByRole('toolbar').getByRole('button', { name: 'Endgültig löschen' }).click()
  const asked = page.getByRole('dialog', { name: '„teaser.png“ endgültig löschen?' })
  await expect(asked.getByRole('link', { name: 'Aktuelles' })).toBeVisible()
  await expect(asked.getByText('Wiederherstellen ist danach nicht mehr möglich.')).toBeVisible()
  await expect(asked.locator('[data-test=remove-confirm]')).toBeEnabled()
  await asked.getByRole('button', { name: 'Abbrechen' }).click()
  expect((await adminApi.call('POST', '/media/trash/purge', { ids: [id] })).skipped).toEqual([
    { id, reason: 'referenced', total: 1 },
  ])

  await page.getByRole('button', { name: 'teaser.png wiederherstellen' }).click()
  await expect(page.getByRole('checkbox', { name: 'teaser.png auswählen' })).toBeHidden()
  expect((await adminApi.raw('GET', `/media/${id}`)).status).toBe(200)
})

test('a file used only by an image block inside a column warns before the trash and the dialog names the page', async ({
  page,
  adminApi,
}) => {
  const id = idOf(await adminApi.upload('column.png', gradientPng(400, 300, [60, 160, 60], [20, 40, 120])))
  const created = await adminApi.call('POST', '/pages', {
    locale: 'de',
    slug: 'spalten-bild',
    title: 'Spalten mit Bild',
    status: 'draft',
    body: [
      {
        id: 'c1',
        type: 'columns',
        props: {},
        slots: { left: [{ id: 'c2', type: 'image', props: { image: id, alt: 'Ein Verlauf' } }], right: [] },
      },
    ],
  })
  const pageId = idOf(created)

  const refused = await adminApi.raw('DELETE', `/media/${id}`)
  expect(refused.status).toBe(409)
  expect(refused.text).toContain(`"id":"${pageId}"`)

  await page.goto('/admin/media')
  await page.getByRole('button', { name: /^column\.png/ }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Löschen', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '„column.png“ löschen?' })
  await expect(dialog.getByText('Verwendet in')).toBeVisible()
  await expect(dialog.getByRole('link', { name: 'Spalten mit Bild' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Abbrechen' }).click()
  expect((await adminApi.raw('GET', `/media/${id}`)).status).toBe(200)
})

test('several unused files go to the trash at once without a dialog and come back with undo', async ({
  page,
  adminApi,
}) => {
  const first = idOf(await adminApi.upload('erstes.png', gradientPng(120, 80, [20, 20, 200], [200, 200, 20])))
  const second = idOf(await adminApi.upload('zweites.png', gradientPng(120, 80, [200, 20, 20], [20, 200, 200])))

  await page.goto('/admin/media')
  await page.getByRole('checkbox', { name: 'erstes.png auswählen' }).check()
  await page.getByRole('checkbox', { name: 'zweites.png auswählen' }).check()
  const bar = page.getByRole('toolbar', { name: '2 ausgewählt' })
  await expect(bar).toBeVisible()
  const trashed = page.waitForResponse(
    (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/media/trash',
  )
  await bar.getByRole('button', { name: 'Löschen', exact: true }).click()
  expect((await trashed).status()).toBe(200)
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByRole('button', { name: /^erstes\.png/ })).toBeHidden()
  await expect(page.getByRole('button', { name: /^zweites\.png/ })).toBeHidden()

  const toast = page
    .getByRole('region', { name: 'Benachrichtigungen' })
    .getByText('2 Dateien in den Papierkorb verschoben')
  await expect(toast).toBeVisible()
  await page.getByRole('region', { name: 'Benachrichtigungen' }).getByRole('button', { name: 'Rückgängig' }).click()
  await expect(page.getByRole('button', { name: /^erstes\.png/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^zweites\.png/ })).toBeVisible()
  expect((await adminApi.raw('GET', `/media/${first}`)).status).toBe(200)
  expect((await adminApi.raw('GET', `/media/${second}`)).status).toBe(200)
})

function httpLogLine(requestId: string): Record<string, unknown> | undefined {
  for (const line of readFileSync(SERVER_LOG, 'utf8').split('\n')) {
    if (!line.includes(`"requestId":"${requestId}"`)) continue
    const parsed: unknown = JSON.parse(line.slice(line.indexOf('{')))
    if (isRecord(parsed) && parsed.message === 'http') return parsed
  }
  return undefined
}

async function startUpload(page: Page, name: string, buffer: Buffer): Promise<void> {
  await page.goto('/admin/media')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Hochladen' }).click()
  await (await chooser).setFiles({ name, mimeType: 'image/png', buffer })
  await page.getByRole('dialog', { name: 'Dateien hochladen' }).getByRole('button', { name: '1 hochladen' }).click()
}

test('an upload carries a request id that the server echoes and writes into its request log line', async ({ page }) => {
  const uploaded = page.waitForResponse(
    (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/media',
  )
  await startUpload(page, 'logged.png', gradientPng(120, 80, [30, 160, 90], [160, 30, 90]))
  const response = await uploaded
  expect(response.status()).toBeLessThan(300)

  const requestId = (await response.request().allHeaders())['x-request-id'] ?? ''
  expect(requestId).toMatch(/^[0-9a-f]{12}$/)
  expect(response.headers()['x-request-id']).toBe(requestId)
  await expect
    .poll(() => httpLogLine(requestId))
    .toMatchObject({ method: 'POST', path: '/api/media', pipeline: 'uploadMedia', status: response.status() })
})

const LARGEST_UPLOAD = 6 * 1024 * 1024

async function fillUploadRoom(baseUrl: string): Promise<Socket[]> {
  const { hostname, port } = new URL(baseUrl)
  const sockets = Array.from({ length: 8 }, () => connect(Number(port), hostname))
  await Promise.all(
    sockets.map(
      (socket) =>
        new Promise<void>((resolve, reject) => {
          socket.on('error', reject)
          socket.write(
            `POST /api/media HTTP/1.1\r\nhost: ${hostname}:${port}\r\ncontent-type: multipart/form-data; boundary=held\r\ncontent-length: ${LARGEST_UPLOAD}\r\n\r\n`,
          )
          socket.write(Buffer.alloc(LARGEST_UPLOAD - 1, 'x'), () => resolve())
        }),
    ),
  )
  return sockets
}

test('an upload the server has no room for is repeated by itself and stored once, while signing in goes on', async ({
  page,
  adminApi,
  baseURL,
}) => {
  const answers: number[] = []
  page.on('response', (response) => {
    if (response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/media')
      answers.push(response.status())
  })
  const stalled = await fillUploadRoom(baseURL ?? BASE_URL)
  try {
    await startUpload(page, 'ausgelastet.png', gradientPng(120, 80, [90, 60, 170], [240, 210, 120]))
    const uploads = page.getByRole('region', { name: 'Uploads' })
    await expect(uploads.getByText('Server ausgelastet')).toBeVisible()
    await expect(uploads.getByText('Der Upload wird automatisch wiederholt (Versuch 1 von 5).')).toBeVisible()
    await new Api(baseURL ?? BASE_URL).login(ADMIN.username, ADMIN.password)
  } finally {
    for (const socket of stalled) socket.destroy()
  }
  await expect(page.getByRole('button', { name: /ausgelastet\.png/ })).toBeVisible({ timeout: 20_000 })
  await expect.poll(() => answers.at(-1)).toBeLessThan(300)
  expect(answers.slice(0, -1)).toEqual(answers.slice(0, -1).map(() => 503))
  expect(answers.length).toBeGreaterThan(1)
  expect((await adminApi.call('GET', '/media?q=ausgelastet')).total).toBe(1)
})

test('an upload a proxy refuses in front of the server says so and offers a copyable error id', async ({ page }) => {
  let requestId = ''
  await page.route('**/api/media', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    requestId = (await route.request().allHeaders())['x-request-id'] ?? ''
    return route.fulfill({
      status: 413,
      contentType: 'text/html',
      body: '<html><body><h1>413 Request Entity Too Large</h1></body></html>',
    })
  })

  await startUpload(page, 'refused.png', gradientPng(120, 80, [200, 120, 30], [30, 120, 200]))

  await expect.poll(() => requestId).toMatch(/^[0-9a-f]{12}$/)
  const message = page.getByText('Die Datei ist zu groß für den Server.', { exact: true }).first()
  await expect(message).toBeVisible()
  await expect(page.getByRole('button', { name: `Fehler-ID ${requestId} kopieren` }).first()).toBeVisible()
  await expect(page.getByText('Request Entity Too Large')).toHaveCount(0)
  await expect(page.getByText('Der Server hat nicht geantwortet.')).toHaveCount(0)
})

async function dropFolders(page: Page, names: string[]): Promise<void> {
  await page.evaluate((folderNames) => {
    const entries = folderNames.map((name) => ({
      isFile: false,
      isDirectory: true,
      name,
      createReader: () => ({
        done: false,
        readEntries(ok: (batch: unknown[]) => void) {
          const file = {
            isFile: true,
            isDirectory: false,
            name: 'bild.txt',
            file: (resolve: (f: File) => void) => {
              resolve(new File(['x'], 'bild.txt', { type: 'text/plain' }))
            },
          }
          const first = !this.done
          this.done = true
          ok(first ? [file] : [])
        },
      }),
    }))
    let next = 0
    Object.defineProperty(DataTransferItem.prototype, 'webkitGetAsEntry', {
      value: () => {
        const entry = entries[next % entries.length]
        next += 1
        return entry
      },
    })
    const transfer = new DataTransfer()
    for (const name of folderNames) transfer.items.add(new File([''], name))
    document
      .querySelector('.media-library')
      ?.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }))
  }, names)
}

test('a dropped folder whose name leaves nothing is listed under the localized fallback name', async ({ page }) => {
  await page.goto('/admin/media')
  await expect(page.getByRole('button', { name: 'Hochladen' })).toBeVisible()
  await quiet(page)
  await dropFolders(page, ['日本'])
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Ordnernamen an die erlaubten Zeichen angepasst')
  await expect(dialog.locator('.media-upload__renamed li')).toContainText('Ordner')
  await expect(dialog.locator('.media-upload__renamed li')).not.toContainText('folder')
})

test('a dropped folder that exists in the library is announced as going into it, a new one is not', async ({
  page,
  adminApi,
}) => {
  await adminApi.upload('vorhanden.png', gradientPng(120, 80, [40, 100, 60], [200, 220, 90]), 'Ablage')
  await page.goto('/admin/media')
  await expect(page.locator('[data-test="folder-Ablage"]')).toBeVisible()
  await dropFolders(page, ['Ablage', 'Neuland'])
  const lines = page.getByRole('dialog').locator('[data-test="upload-existing-folders"] li')
  await expect(lines).toHaveText(['„Ablage“ wird in den vorhandenen Ordner „Ablage“ gelegt.'])
})

const REFUSAL =
  /Zu viele Pixel: Das Bild hat 8\.000\s×\s7\.000 Pixel \(56 Megapixel\), erlaubt sind höchstens 52 Megapixel\.\s*Lösung: Auf etwa 7\.700 Pixel an der längeren Seite verkleinern\./

async function chooseBigAndSmall(page: Page): Promise<void> {
  await page.goto('/admin/media')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Hochladen' }).click()
  await (
    await chooser
  ).setFiles([
    { name: 'riesig.png', mimeType: 'image/png', buffer: blankPng(8000, 7000) },
    { name: 'passt.png', mimeType: 'image/png', buffer: gradientPng(300, 200, [20, 140, 90], [220, 200, 60]) },
  ])
}

test('an image with more pixels than the limit is skipped in the dialog before anything is sent', async ({ page }) => {
  await chooseBigAndSmall(page)
  const dialog = page.getByRole('dialog', { name: 'Dateien hochladen' })
  await expect(dialog.getByText(REFUSAL)).toBeVisible()
  await expect(dialog.getByText('Wird übersprungen', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: '1 hochladen' }).click()

  const panel = page.getByRole('list', { name: 'Uploads' })
  await expect(page.getByRole('button', { name: /^passt\.png/ })).toBeVisible({ timeout: 30_000 })
  await expect(panel.getByText(REFUSAL)).toBeVisible()
  await expect(page.getByText('1\u00a0hochgeladen\u00a0· 1\u00a0übersprungen', { exact: true }).first()).toBeVisible()
  await expect(page.getByText(/Fehler/)).toHaveCount(0)
})

test('the server refuses an image over the limit as skipped, next to the one that fits, when the browser knows no limit', async ({
  page,
}) => {
  await page.route('**/api/limits', async (route) => {
    const response = await route.fetch()
    const body: unknown = await response.json()
    await route.fulfill({ response, json: { ...(isRecord(body) ? body : {}), maxUploadPixels: null } })
  })
  await chooseBigAndSmall(page)
  const dialog = page.getByRole('dialog', { name: 'Dateien hochladen' })
  await dialog.getByRole('button', { name: '2 hochladen' }).click()

  const panel = page.getByRole('list', { name: 'Uploads' })
  await expect(panel.getByText(REFUSAL)).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('too-many-pixels')).toHaveCount(0)
  await expect(page.getByText('VALIDATION')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^passt\.png/ })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('1\u00a0hochgeladen\u00a0· 1\u00a0übersprungen', { exact: true }).first()).toBeVisible()
  await expect(page.getByText(/Fehler/)).toHaveCount(0)
})
