import type { Page, Route } from '@playwright/test'
import { idOf, isRecord, type Api } from '../../support/api.ts'
import { save, saveButton, treeBlock } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { gradientPng } from '../../support/png.ts'

test.use({ storageState: ADMIN_STATE })

test('an upload into a block goes on while another block is chosen and is stored in the block it was started in', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'hochladen-nebenbei',
      title: 'Hochladen nebenbei',
      status: 'draft',
      body: [
        { id: 'h1', type: 'hero', props: { heading: 'Kopf' } },
        { id: 'p1', type: 'prose', props: { body: '<p>Darunter</p>' } },
      ],
    }),
  )
  const held: Route[] = []
  await page.route('**/api/media', (route) =>
    route.request().method() === 'POST' ? void held.push(route) : route.continue(),
  )
  try {
    await page.goto(`/admin/pages/${id}?locale=de`)
    await treeBlock(page, 'Hero').click()
    const field = page.locator('[data-field-key="image"]')
    await field.locator('input[type="file"]').setInputFiles({
      name: 'nebenbei.png',
      mimeType: 'image/png',
      buffer: gradientPng(80, 40, [30, 90, 200], [240, 240, 240]),
    })
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /hochladen$/i })
      .click()
    await expect.poll(() => held.length).toBe(1)
    await expect(field.locator('.media-upload-row')).toContainText('nebenbei.png')

    await treeBlock(page, 'Fließtext').click()
    await expect(field).toHaveCount(0)
    await treeBlock(page, 'Hero').click()
    await expect(field.locator('.media-upload-row')).toContainText('nebenbei.png')
    await treeBlock(page, 'Fließtext').click()

    const stored = page.waitForResponse(
      (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/media',
    )
    await held[0]!.continue()
    await stored
    await treeBlock(page, 'Hero').click()
    await expect(field.locator('.field-media__filename')).toHaveText('nebenbei.png')
    await expect(field.locator('.media-upload-row')).toHaveCount(0)

    await save(page)
    const record = await adminApi.call('GET', `/admin/pages/${id}?locale=de`)
    const blocks: unknown[] = Array.isArray(record.body) ? record.body : []
    const hero = blocks[0]
    expect(isRecord(hero) && isRecord(hero.props) ? typeof hero.props.image : '').toBe('string')
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

const picture = (name: string) => ({
  name,
  mimeType: 'image/png',
  buffer: gradientPng(80, 40, [30, 90, 200], [240, 240, 240]),
})

async function holdUploads(page: Page): Promise<Route[]> {
  const held: Route[] = []
  await page.route('**/api/media', (route) =>
    route.request().method() === 'POST' ? void held.push(route) : route.continue(),
  )
  return held
}

async function upload(page: Page, name: string, held: Route[]): Promise<void> {
  await page.locator('[data-field-key="image"] input[type="file"]').setInputFiles(picture(name))
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /hochladen$/i })
    .click()
  await expect.poll(() => held.length).toBe(1)
}

async function heroPage(adminApi: Api, slug: string): Promise<string> {
  return idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug,
      title: slug,
      status: 'draft',
      body: [
        { id: 'h1', type: 'hero', props: { heading: 'Kopf' } },
        { id: 'p1', type: 'prose', props: { body: '<p>Darunter</p>' } },
      ],
    }),
  )
}

test('an upload that fails while another block is chosen is said at once and leads back to its field', async ({
  page,
  adminApi,
}) => {
  const id = await heroPage(adminApi, 'hochladen-fehlschlag')
  const held = await holdUploads(page)
  try {
    await page.goto(`/admin/pages/${id}?locale=de`)
    await treeBlock(page, 'Hero').click()
    await upload(page, 'fehlt.png', held)
    await treeBlock(page, 'Fließtext').click()

    await held[0]!.abort('failed')
    const toast = page.locator('.ui-toast').filter({ hasText: 'fehlt.png' })
    await expect(toast).toContainText(
      '„fehlt.png“ für „Bild“: Der Server hat nicht geantwortet. Ob die Datei angekommen ist, ist unbekannt.',
    )
    await toast.getByRole('button', { name: 'Zum Feld' }).click()

    await expect(page.locator('[data-field-key="image"] .media-upload-row')).toContainText('fehlt.png')
    await expect(toast).toHaveCount(0)
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('publishing while a picture is still uploading says that the page went out without it', async ({
  page,
  adminApi,
}) => {
  const id = await heroPage(adminApi, 'hochladen-veroeffentlichen')
  const held = await holdUploads(page)
  try {
    await page.goto(`/admin/pages/${id}?locale=de`)
    await treeBlock(page, 'Hero').click()
    await upload(page, 'spaeter.png', held)
    await treeBlock(page, 'Fließtext').click()

    await page.getByRole('button', { name: 'Veröffentlichen', exact: true }).click()

    const toast = page.locator('.ui-toast').filter({ hasText: 'Veröffentlicht ohne „spaeter.png“' })
    await expect(toast).toContainText('Nach dem Upload speichern')
    await expect(page.locator('.ui-toast')).toHaveCount(1)
    await held[0]!.continue()
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('a new page saved while the picture of a block that is not chosen uploads is created once, with the picture', async ({
  page,
  adminApi,
}) => {
  let writes = 0
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/pages') writes += 1
  })
  const held = await holdUploads(page)
  let id = ''
  try {
    await page.goto('/admin/pages/new?locale=de')
    await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('Neu mit Bild im Block')
    for (const block of ['Hero', 'Fließtext']) {
      await page.getByRole('button', { name: 'Block hinzufügen' }).first().click()
      await page
        .getByRole('dialog', { name: 'Block wählen' })
        .getByRole('button', { name: new RegExp(`^${block}`) })
        .last()
        .click()
      if (block === 'Hero') await upload(page, 'neu.png', held)
    }

    const asked = page.getByRole('dialog', { name: 'Hochladen abbrechen und Seite verlassen?' })
    await saveButton(page).click()
    await expect(asked).toContainText('Der Eintrag wird gespeichert. Noch nicht hochgeladene Dateien gehen verloren')
    await asked.getByRole('button', { name: 'Weiter hochladen' }).click()
    expect(writes).toBe(0)
    const stored = page.waitForResponse(
      (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/media',
    )
    await held[0]!.continue()
    await stored
    await treeBlock(page, 'Hero').click()
    await expect(page.locator('[data-field-key="image"] .field-media__filename')).toHaveText('neu.png')

    await saveButton(page).click()
    await expect(page).not.toHaveURL(/\/new/)
    id = new URL(page.url()).pathname.split('/').at(-1) ?? ''
    expect(writes).toBe(1)
    const record = await adminApi.call('GET', `/admin/pages/${id}?locale=de`)
    const blocks: unknown[] = Array.isArray(record.body) ? record.body : []
    const hero = blocks[0]
    expect(isRecord(hero) && isRecord(hero.props) ? typeof hero.props.image : '').toBe('string')
  } finally {
    if (id) await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('saving while a picture uploads says the record lacks it, and later where the picture is', async ({
  page,
  adminApi,
}) => {
  const id = await heroPage(adminApi, 'hochladen-speichern')
  const held = await holdUploads(page)
  try {
    await page.goto(`/admin/pages/${id}?locale=de`)
    await treeBlock(page, 'Hero').click()
    await upload(page, 'danach.png', held)
    await treeBlock(page, 'Fließtext').click()
    await expect(page.locator('.block-tree__upload-icon')).toBeVisible()
    await page.locator('.ProseMirror').fill('Geändert')

    await saveButton(page).click()
    const toast = page.locator('.ui-toast')
    await expect(toast).toContainText('Gespeichert ohne „danach.png“: Der Upload läuft noch.')

    await held[0]!.continue()
    await expect(toast.filter({ hasText: 'Gespeichert ohne' })).toHaveCount(0)
    await expect(toast).toContainText('„danach.png“ ist jetzt im Feld „Bild“. Noch nicht gespeichert.')
    await expect(toast).toHaveCount(1)
    await expect(page.locator('.block-tree__upload-icon')).toHaveCount(0)
    await treeBlock(page, 'Hero').click()
    await expect(page.locator('[data-field-key="image"] .field-media__filename')).toHaveText('danach.png')
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('an upload that fails after its page was saved replaces the message about the save', async ({
  page,
  adminApi,
}) => {
  const id = await heroPage(adminApi, 'hochladen-danach-fehler')
  const held = await holdUploads(page)
  try {
    await page.goto(`/admin/pages/${id}?locale=de`)
    await treeBlock(page, 'Hero').click()
    await upload(page, 'doch-nicht.png', held)
    await treeBlock(page, 'Fließtext').click()
    await page.locator('.ProseMirror').fill('Geändert')
    await saveButton(page).click()
    const toast = page.locator('.ui-toast')
    await expect(toast).toContainText('Gespeichert ohne')

    await held[0]!.abort('failed')

    await expect(toast.filter({ hasText: 'Gespeichert ohne' })).toHaveCount(0)
    await expect(toast).toContainText('„doch-nicht.png“ für „Bild“:')
    await expect(toast).toHaveCount(1)
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('a file for a block that was removed meanwhile is said to be not inserted', async ({ page, adminApi }) => {
  const id = await heroPage(adminApi, 'hochladen-entfernt')
  const held = await holdUploads(page)
  try {
    await page.goto(`/admin/pages/${id}?locale=de`)
    await treeBlock(page, 'Hero').click()
    await upload(page, 'ohne-block.png', held)
    await page.locator('.block-fields-toolbar__remove').click()

    await held[0]!.continue()

    await expect(page.locator('.ui-toast').filter({ hasText: 'ohne-block.png' })).toContainText(
      'Der Block „Hero“ wurde inzwischen gelöscht.',
    )
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('a picture the server refuses while another block is chosen is said at once', async ({ page, adminApi }) => {
  const id = await heroPage(adminApi, 'hochladen-abgelehnt')
  const held = await holdUploads(page)
  try {
    await page.goto(`/admin/pages/${id}?locale=de`)
    await treeBlock(page, 'Hero').click()
    await upload(page, 'abgelehnt.png', held)
    await treeBlock(page, 'Fließtext').click()

    await held[0]!.fulfill({
      status: 415,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'unsupported media type', code: 'UNSUPPORTED', retryable: false }),
    })

    await expect(page.locator('.ui-toast')).toContainText(
      '„abgelehnt.png“ wurde nicht hochgeladen. Dateien vom Typ .png sind nicht erlaubt.',
    )
    await expect(page.locator('.block-tree__upload-icon')).toHaveCount(0)
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test("a picture that arrives during a save conflict is not put over the other side's picture, and that is said", async ({
  page,
  adminApi,
}) => {
  const form = new FormData()
  form.append(
    'file',
    new Blob([new Uint8Array(gradientPng(80, 40, [200, 60, 30], [240, 240, 240]))], { type: 'image/png' }),
    'deren.png',
  )
  const theirs = idOf(await adminApi.call('POST', '/media', undefined, form))
  const id = await heroPage(adminApi, 'hochladen-konflikt')
  const held = await holdUploads(page)
  try {
    await page.goto(`/admin/pages/${id}?locale=de`)
    await treeBlock(page, 'Hero').click()
    await upload(page, 'meins.png', held)
    await treeBlock(page, 'Fließtext').click()
    await page.locator('.ProseMirror').fill('Meins')
    const read = await adminApi.versionOf(`/pages/${id}?locale=de`)
    await adminApi.call('PATCH', `/pages/${id}?expectedUpdatedAt=${read}`, {
      locale: 'de',
      body: [
        { id: 'h1', type: 'hero', props: { heading: 'Kopf', image: theirs } },
        { id: 'p1', type: 'prose', props: { body: '<p>Deren</p>' } },
      ],
    })
    await saveButton(page).click()
    const dialog = page.getByRole('dialog')
    await dialog
      .getByRole('group', { name: /^Fassung für Fließtext/ })
      .getByRole('button', { name: 'Ihre Fassung' })
      .click()

    await held[0]!.continue()
    await expect(page.locator('.block-tree__upload-icon')).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Übernehmen und speichern' }).click()

    await expect(page.locator('.ui-toast').filter({ hasText: 'wurde nicht eingefügt' })).toContainText(
      '„meins.png“ wurde nicht eingefügt. Das Feld „Bild“ hat inzwischen eine andere Datei.',
    )
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
    await adminApi.raw('DELETE', `/media/${theirs}`)
  }
})
