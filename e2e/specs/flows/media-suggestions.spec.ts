import { mkdirSync } from 'node:fs'
import type { Locator, Page, TestInfo } from '@playwright/test'
import { idOf, isRecord, type Api, type Json } from '../../support/api.ts'
import { violations } from '../../support/axe.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { gradientPng } from '../../support/png.ts'

test.use({ storageState: ADMIN_STATE })

const SCHEMES = ['light', 'dark'] as const
const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]
const SHOTS = process.env.KESTREL_E2E_SHOTS
const META = '.media-viewer__meta'
const TOOL = { tool: 'Playground test provider', model: 'canned-texts-1' }

async function shoot(
  page: Page,
  testInfo: TestInfo,
  state: string,
  anchor = META,
  prepare?: () => Promise<void>,
): Promise<void> {
  const original = page.viewportSize()
  for (const scheme of SCHEMES) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport)
      await prepare?.()
      await page
        .locator(anchor)
        .first()
        .evaluate((element) => element.scrollIntoView({ block: 'center' }))
      const body = await page.screenshot()
      await testInfo.attach(`${state}-${scheme}-${viewport.width}`, { body, contentType: 'image/png' })
      if (SHOTS !== undefined) {
        mkdirSync(SHOTS, { recursive: true })
        await page.screenshot({ path: `${SHOTS}/${state}-${scheme}-${viewport.width}.png` })
      }
    }
  }
  await page.emulateMedia({ colorScheme: 'light' })
  if (original) await page.setViewportSize(original)
}

async function upload(adminApi: Api, name: string): Promise<string> {
  return idOf(await adminApi.upload(name, gradientPng(320, 200, [40, 120, 160], [220, 180, 90])))
}

const escaped = (name: string) => name.replace(/[.-]/g, '\\$&')

async function openViewer(page: Page, name: string, alt = 'Alternativtext') {
  await page.goto('/admin/media')
  await page.getByRole('button', { name: new RegExp(escaped(name)) }).dblclick()
  const viewer = page.getByRole('dialog', { name })
  await expect(viewer).toBeVisible()
  await expect(viewer.getByRole('textbox', { name: alt })).toBeEnabled()
  return viewer
}

const de = {
  request: 'Texte vorschlagen',
  retry: 'Erneut versuchen',
  go: 'Herunterladen',
  cancel: 'Abbrechen',
  alt: 'Alternativtext',
  ai: 'KI-Text',
  mixed: 'KI-Text, bearbeitet',
}
const en = {
  request: 'Suggest texts',
  retry: 'Retry',
  go: 'Download',
  cancel: 'Cancel',
  alt: 'Alt text',
  ai: 'AI text',
  mixed: 'AI text, edited',
}

async function ask(viewer: Locator, words = de): Promise<void> {
  await viewer.getByRole('button', { name: words.request }).click()
  await viewer.getByRole('button', { name: words.go, exact: true }).click()
}

function originOf(item: Json, field: string): Json | null {
  const origins = item.textOrigin
  const origin = isRecord(origins) ? origins[field] : null
  return isRecord(origin) ? origin : null
}

test('a suggestion needs the download confirmed, fills the empty texts as unsaved edits and is saved with its origin', async ({
  page,
  adminApi,
}, testInfo) => {
  const id = await upload(adminApi, 'harbour-view.png')
  const viewer = await openViewer(page, 'harbour-view.png')

  await viewer.getByRole('button', { name: de.request }).click()
  await expect(viewer.getByText(/einmalig ein Download von/)).toBeVisible()
  await expect(viewer.getByRole('button', { name: de.request })).toHaveCount(0)
  await expect(viewer.getByRole('button', { name: de.go, exact: true })).toBeFocused()
  await shoot(page, testInfo, 'confirm')

  await viewer.getByRole('button', { name: de.cancel }).click()
  await expect(viewer.getByRole('button', { name: de.request })).toBeFocused()
  await expect(viewer.getByRole('textbox', { name: de.alt })).toHaveValue('')

  await ask(viewer)
  await expect(viewer.getByRole('textbox', { name: de.alt })).toHaveValue('Testvorschlag: harbour view')
  await expect(viewer.getByRole('textbox', { name: de.alt })).toBeFocused()
  await expect(viewer.getByText('Vorschläge können falsch sein.')).toBeVisible()
  await expect(viewer.getByText(de.ai, { exact: true })).toHaveCount(2)
  await expect(viewer.getByText('Vorschlag eingefügt. Den Text prüfen.')).toBeAttached()
  await shoot(page, testInfo, 'suggestion')

  await viewer.getByRole('button', { name: 'Speichern' }).click()
  await expect(viewer).toBeHidden()
  const saved = await adminApi.call('GET', `/media/${id}?locale=de`)
  expect(saved.alt).toBe('Testvorschlag: harbour view')
  expect(originOf(saved, 'alt')).toEqual({ kind: 'ai', ...TOOL })
  expect(originOf(saved, 'title')).toBeNull()

  const again = await openViewer(page, 'harbour-view.png')
  await expect(again.getByText(de.ai, { exact: true })).toHaveCount(2)
  await again.getByRole('textbox', { name: de.alt }).fill('Hafen bei Sonnenaufgang')
  await expect(again.getByText(de.mixed)).toBeVisible()
  await shoot(page, testInfo, 'edited')
  await again.getByRole('button', { name: 'Speichern' }).click()
  await expect(again).toBeHidden()
  const edited = await adminApi.call('GET', `/media/${id}?locale=de`)
  expect(originOf(edited, 'alt')).toEqual({ kind: 'mixed', ...TOOL })
  expect(originOf(edited, 'description')).toEqual({ kind: 'ai', ...TOOL })
})

test('a filled text is only replaced when the editor takes the suggestion, with several long offers at once', async ({
  page,
  adminApi,
}, testInfo) => {
  const name = 'several-long-offers-harbour-view-with-an-extremely-long-file-name-that-keeps-going.png'
  const id = await upload(adminApi, name)
  await adminApi.write('PATCH', `/media/${id}`, {
    locale: 'de',
    alt: 'Ein Hafen',
    title: 'Hafen',
    description: 'Ein kleiner Hafen am Morgen.',
  })
  const viewer = await openViewer(page, name)

  await ask(viewer)
  const offer = viewer.getByRole('group', { name: 'Vorschlag für Alternativtext' })
  await expect(offer).toBeVisible()
  await expect(viewer.getByRole('group', { name: /^Vorschlag für/ })).toHaveCount(3)
  await expect(viewer.getByRole('textbox', { name: de.alt })).toHaveValue('Ein Hafen')
  await shoot(page, testInfo, 'offers')

  await viewer.getByRole('group', { name: 'Vorschlag für Titel' }).getByRole('button', { name: 'Verwerfen' }).click()
  await expect(viewer.getByRole('textbox', { name: 'Titel' })).toBeFocused()
  await expect(viewer.getByRole('group', { name: /^Vorschlag für/ })).toHaveCount(2)

  await offer.getByRole('button', { name: 'Übernehmen: Vorschlag für Alternativtext' }).click()
  await expect(viewer.getByRole('textbox', { name: de.alt })).toHaveValue(/^Testvorschlag: several long offers/)
  await expect(viewer.getByRole('textbox', { name: de.alt })).toBeFocused()
  await expect(viewer.getByText('Vorschlag übernommen. Den Text prüfen.')).toBeAttached()
  await expect(viewer.getByRole('group', { name: 'Vorschlag für Alternativtext' })).toHaveCount(0)
  await shoot(page, testInfo, 'offers-taken')
})

async function replaceWithOtherPicture(page: Page, viewer: Locator): Promise<void> {
  await viewer.getByRole('button', { name: 'Datei ersetzen' }).click()
  const dialog = page.getByRole('dialog', { name: /^„.+“ ersetzen\?$/ }).last()
  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'other.png',
    mimeType: 'image/png',
    buffer: gradientPng(800, 400, [200, 60, 60], [250, 250, 250]),
  })
  await dialog.getByRole('button', { name: 'Datei ersetzen' }).click()
  await expect(dialog).toBeHidden()
}

test('replacing the file keeps a taken text marked and says that the AI texts describe the previous one', async ({
  page,
  adminApi,
}, testInfo) => {
  const name = 'replaced-view.png'
  const id = await upload(adminApi, name)
  const viewer = await openViewer(page, name)
  const alt = viewer.getByRole('textbox', { name: de.alt })
  await ask(viewer)
  await expect(alt).toHaveValue('Testvorschlag: replaced view')

  await replaceWithOtherPicture(page, viewer)

  await expect(
    viewer.getByRole('alert').filter({ hasText: 'Die KI-Texte beschreiben noch die vorherige Datei.' }),
  ).toBeVisible()
  await expect(alt).toHaveValue('Testvorschlag: replaced view')
  await expect(viewer.getByText(de.ai, { exact: true })).toHaveCount(2)
  expect(await violations(page)).toEqual([])
  await shoot(page, testInfo, 'replaced')

  await viewer.getByRole('button', { name: 'Speichern' }).click()
  await expect(viewer).toBeHidden()
  const saved = await adminApi.call('GET', `/media/${id}?locale=de`)
  expect(originOf(saved, 'alt')).toEqual({ kind: 'ai', ...TOOL })
})

test('replacing the file drops the offers for the previous one and says so', async ({ page, adminApi }, testInfo) => {
  const name = 'replaced-offers-view.png'
  const id = await upload(adminApi, name)
  await adminApi.write('PATCH', `/media/${id}`, { locale: 'de', alt: 'Ein Hafen' })
  const viewer = await openViewer(page, name)
  await ask(viewer)
  const offer = viewer.getByRole('group', { name: 'Vorschlag für Alternativtext' })
  await expect(offer).toBeVisible()
  await viewer.getByRole('textbox', { name: 'Beschreibung' }).fill('')

  await replaceWithOtherPicture(page, viewer)

  await expect(offer).toHaveCount(0)
  await expect(
    viewer.getByRole('alert').filter({ hasText: 'Die Vorschläge zur vorherigen Datei wurden entfernt.' }),
  ).toBeVisible()
  await expect(viewer.getByRole('textbox', { name: de.alt })).toHaveValue('Ein Hafen')
  await expect(viewer.getByText(de.ai, { exact: true })).toHaveCount(0)
  await shoot(page, testInfo, 'replaced-offers-dropped')
})

test('replacing the file while a suggestion is being written stops it and says so', async ({
  page,
  adminApi,
}, testInfo) => {
  const name = 'hold-write-replaced.png'
  await upload(adminApi, name)
  const viewer = await openViewer(page, name)
  await ask(viewer)
  await expect(viewer.getByRole('progressbar', { name: 'Vorschlag wird erstellt' })).toBeVisible()

  await replaceWithOtherPicture(page, viewer)

  await expect(
    viewer.getByRole('alert').filter({ hasText: 'Die Anfrage zur vorherigen Datei wurde abgebrochen.' }),
  ).toBeVisible()
  await expect(viewer.getByRole('progressbar')).toHaveCount(0)
  await expect(viewer.getByRole('button', { name: de.request })).toBeVisible()
  await shoot(page, testInfo, 'replaced-request-stopped')
})

test('loading names the download with its percent and size, the unknown total, and then the writing', async ({
  page,
  adminApi,
}, testInfo) => {
  await upload(adminApi, 'hold-download-view.png')
  const viewer = await openViewer(page, 'hold-download-view.png')
  await ask(viewer)
  const bar = viewer.getByRole('progressbar', { name: 'Wird heruntergeladen' })
  await expect(bar).toHaveAttribute('aria-valuenow', '38')
  await expect(viewer.getByText(/18,0\sMB von 48,0\sMB/)).toBeVisible()
  await expect(viewer.getByRole('button', { name: de.cancel })).toBeFocused()
  await shoot(page, testInfo, 'loading-download')
  await viewer.getByRole('button', { name: de.cancel }).click()
  await expect(viewer.getByRole('button', { name: de.request })).toBeFocused()

  await upload(adminApi, 'hold-download-unsized-view.png')
  const unsized = await openViewer(page, 'hold-download-unsized-view.png')
  await ask(unsized)
  await expect(unsized.getByText(/MB geladen/)).toBeVisible()
  await expect(unsized.getByRole('progressbar', { name: 'Wird heruntergeladen' })).not.toHaveAttribute('aria-valuenow')
  await shoot(page, testInfo, 'loading-unsized')
  await unsized.getByRole('button', { name: de.cancel }).click()

  await upload(adminApi, 'hold-write-view.png')
  const write = await openViewer(page, 'hold-write-view.png')
  await ask(write)
  await expect(write.getByRole('progressbar', { name: 'Vorschlag wird erstellt' })).toBeVisible()
  await expect(write.getByRole('progressbar', { name: 'Vorschlag wird erstellt' })).not.toHaveAttribute('aria-valuenow')
  await shoot(page, testInfo, 'loading-write')
  await write.getByRole('button', { name: de.cancel }).click()
  await expect(write.getByRole('textbox', { name: de.alt })).toHaveValue('')
  await expect(write.getByRole('progressbar')).toHaveCount(0)
})

test('a provider that has nothing usable or refuses says so in plain words', async ({ page, adminApi }, testInfo) => {
  for (const name of ['unusable', 'storage', 'broken', 'unsupported', 'memory'])
    await upload(adminApi, `${name}-view.png`)

  const empty = await openViewer(page, 'unusable-view.png')
  await ask(empty)
  await expect(empty.getByText('Kein brauchbarer Vorschlag für dieses Bild.')).toBeVisible()
  await shoot(page, testInfo, 'empty')

  const storage = await openViewer(page, 'storage-view.png')
  await ask(storage)
  await expect(storage.getByText('nicht genug freier Speicher')).toBeVisible()
  await expect(storage.locator('[data-test="suggest-refused"]')).toHaveClass(/ui-alert--warning/)
  await expect(storage.getByRole('button', { name: de.retry })).toBeFocused()
  await shoot(page, testInfo, 'storage')

  const broken = await openViewer(page, 'broken-view.png')
  await ask(broken)
  await expect(broken.getByText('Der Vorschlag konnte nicht erstellt werden.')).toBeVisible()
  await expect(broken.getByText(/Fehler.ID/)).toHaveCount(0)
  await expect(broken.getByText('provider failed')).toHaveCount(0)
  await shoot(page, testInfo, 'failure')

  const unsupported = await openViewer(page, 'unsupported-view.png')
  await ask(unsupported)
  await expect(unsupported.getByText('Dieser Browser kann keine Vorschläge erstellen.')).toBeVisible()
  await expect(unsupported.getByRole('button', { name: de.request })).toBeDisabled()
  await expect(unsupported.getByRole('button', { name: de.request })).toHaveAttribute(
    'aria-describedby',
    'media-suggest-refusal',
  )
  await shoot(page, testInfo, 'unsupported')

  const memory = await openViewer(page, 'memory-view.png')
  await ask(memory)
  await expect(memory.getByText('der Arbeitsspeicher aus')).toBeVisible()
  await shoot(page, testInfo, 'memory')
})

test("the library's detail column shows the mark of a stored text and keeps it as edited when the text changes", async ({
  page,
  adminApi,
}, testInfo) => {
  const marked = await upload(adminApi, 'detail-marked.png')
  await adminApi.write('PATCH', `/media/${marked}`, {
    locale: 'de',
    alt: 'Ein Hafen',
    textOrigin: { alt: { kind: 'ai', ...TOOL } },
  })
  const form = '[data-test="media-detail"] form'
  const openDetail = async (edit?: string) => {
    await page.goto('/admin/media')
    await page.getByRole('button', { name: /detail-marked\.png/ }).click()
    const narrow = (page.viewportSize()?.width ?? 1440) < 1024
    if (narrow) await page.locator('[data-test="media-selection-details"]').click()
    const detail = page.locator('[data-test="media-detail"]')
    await expect(detail).toBeVisible()
    if (edit !== undefined) await detail.getByRole('textbox', { name: de.alt }).fill(edit)
    return detail
  }

  const stored = await openDetail()
  await expect(stored.getByText(de.ai, { exact: true })).toBeVisible()
  await shoot(page, testInfo, 'detail-ai', form, async () => {
    await openDetail()
  })
  await shoot(page, testInfo, 'detail-mixed', form, async () => {
    const detail = await openDetail('Ein Hafen bei Nacht')
    await expect(detail.getByText(de.mixed)).toBeVisible()
  })

  const detail = await openDetail('Ein Hafen bei Nacht')
  await expect(detail.getByText(de.mixed)).toBeVisible()
  await detail.getByRole('button', { name: 'Speichern' }).click()
  await expect
    .poll(async () => originOf(await adminApi.call('GET', `/media/${marked}?locale=de`), 'alt'))
    .toEqual({ kind: 'mixed', ...TOOL })
  await expect(detail.getByText(de.mixed)).toBeVisible()
})

test('a viewer that cannot save still shows the stored mark', async ({ page, adminApi, freshAdminApi }, testInfo) => {
  const id = await upload(adminApi, 'readonly-marked.png')
  await adminApi.write('PATCH', `/media/${id}`, {
    locale: 'de',
    alt: 'Ein Hafen',
    textOrigin: { alt: { kind: 'ai', ...TOOL } },
  })
  await freshAdminApi.call('POST', '/users', {
    username: 'media-reader',
    password: 'media reader passphrase',
    roles: ['viewer'],
  })
  await page.context().clearCookies()
  await page.goto('/admin/login')
  await page.getByRole('textbox', { name: 'Benutzername' }).fill('media-reader')
  await page.getByLabel('Passwort', { exact: true }).fill('media reader passphrase')
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page).not.toHaveURL(/\/admin\/login/)
  await page.goto('/admin/media')
  await page.getByRole('button', { name: /readonly-marked\.png/ }).dblclick()
  const viewer = page.getByRole('dialog', { name: 'readonly-marked.png' })
  await expect(viewer.getByRole('textbox', { name: de.alt })).toHaveValue('Ein Hafen')
  await expect(viewer.getByText(de.ai, { exact: true })).toBeVisible()
  await expect(viewer.getByRole('button', { name: de.request })).toHaveCount(0)
  await shoot(page, testInfo, 'readonly')
})

test('cancelling a running suggestion leaves the texts empty and the button back', async ({
  page,
  adminApi,
}, testInfo) => {
  await upload(adminApi, 'cancel-view.png')
  const viewer = await openViewer(page, 'cancel-view.png')

  await ask(viewer)
  await expect(viewer.getByRole('progressbar')).toBeVisible()
  await viewer.getByRole('button', { name: de.cancel }).click()
  await expect(viewer.getByRole('button', { name: de.request })).toBeFocused()
  await expect(viewer.getByRole('textbox', { name: de.alt })).toHaveValue('')
  await expect(viewer.getByRole('progressbar')).toHaveCount(0)
  await shoot(page, testInfo, 'idle')
})

test.describe('in English', () => {
  test.use({ locale: 'en-US' })

  test('the states read in English', async ({ page, adminApi }, testInfo) => {
    await upload(adminApi, 'en-harbour-view.png')
    await upload(adminApi, 'en-hold-download-view.png')
    await upload(adminApi, 'en-broken-view.png')
    await upload(adminApi, 'en-unsupported-view.png')

    const viewer = await openViewer(page, 'en-harbour-view.png', en.alt)
    await viewer.getByRole('button', { name: en.request }).click()
    await expect(viewer.getByText(/needs a one-time download|one-time download of/)).toBeVisible()
    await shoot(page, testInfo, 'en-confirm')
    await viewer.getByRole('button', { name: en.go, exact: true }).click()
    await expect(viewer.getByRole('textbox', { name: en.alt })).toHaveValue(/^Testvorschlag: en harbour view/)
    await expect(viewer.getByText(en.ai, { exact: true })).toHaveCount(2)
    await viewer.getByRole('textbox', { name: en.alt }).fill('Harbour at sunrise')
    await expect(viewer.getByText(en.mixed)).toBeVisible()
    await shoot(page, testInfo, 'en-suggestion')

    const loading = await openViewer(page, 'en-hold-download-view.png', en.alt)
    await ask(loading, en)
    await expect(loading.getByRole('progressbar', { name: 'Downloading' })).toBeVisible()
    await shoot(page, testInfo, 'en-loading')

    const broken = await openViewer(page, 'en-broken-view.png', en.alt)
    await ask(broken, en)
    await expect(broken.getByText(/The suggestion couldn't be created/)).toBeVisible()
    await shoot(page, testInfo, 'en-failure')

    const unsupported = await openViewer(page, 'en-unsupported-view.png', en.alt)
    await ask(unsupported, en)
    await expect(unsupported.getByRole('button', { name: en.request })).toBeDisabled()
    await shoot(page, testInfo, 'en-unsupported')
  })
})
