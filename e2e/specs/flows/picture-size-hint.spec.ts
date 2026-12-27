import type { Page } from '@playwright/test'
import { idOf, type Api } from '../../support/api.ts'
import { save, saveButton, treeBlock } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { gradientPng } from '../../support/png.ts'

test.use({ storageState: ADMIN_STATE })

async function portraitJpeg(page: Page, width: number, height: number): Promise<Buffer> {
  const base64 = await page.evaluate(
    ([w, h]) => {
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const context = canvas.getContext('2d')!
      context.fillStyle = '#2a5a90'
      context.fillRect(0, 0, w, h)
      return canvas.toDataURL('image/jpeg').split(',')[1]!
    },
    [width, height] as const,
  )
  const jpeg = Buffer.from(base64, 'base64')
  const tiff = Buffer.from([
    0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0,
  ])
  const exif = Buffer.concat([Buffer.from('Exif\0\0', 'ascii'), tiff])
  const head = Buffer.from([0xff, 0xe1, 0, 0])
  head.writeUInt16BE(exif.length + 2, 2)
  return Buffer.concat([jpeg.subarray(0, 2), head, exif, jpeg.subarray(2)])
}

const picture = async (api: Api, name: string, width: number, height: number): Promise<string> =>
  idOf(await api.upload(name, gradientPng(width, height)))
const imageBlock = (id: string, image: string) => ({ id, type: 'image', props: { image, alt: 'Ein Verlauf' } })
const fields = (page: Page) => page.getByRole('region', { name: 'Block-Felder' })
const hint = (page: Page) => fields(page).locator('.ui-field__warning')

test('a picture narrower than the block shows it gets a hint at the field and in the library, and nothing is refused', async ({
  page,
  adminApi,
}) => {
  const small = await picture(adminApi, 'hinweis-klein.png', 800, 600)
  await picture(adminApi, 'hinweis-gross.png', 1600, 900)
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'bildhinweis',
      title: 'Bildhinweis',
      status: 'published',
      body: [imageBlock('p1', small)],
    }),
  )

  await page.goto(`/admin/pages/${id}?locale=de`)
  await treeBlock(page, 'Bild').click()
  await expect(hint(page)).toContainText('Es ist 800 Pixel breit, der Block zeigt es bis zu 1200 Pixel breit.')
  await expect(hint(page)).toContainText('Lösung: Ein Bild mit mindestens 1200 Pixeln Breite wählen.')
  await expect(saveButton(page)).toBeDisabled()

  await fields(page).getByRole('button', { name: 'hinweis-klein.png ersetzen' }).click()
  const picker = page.getByRole('dialog', { name: 'Datei auswählen' })
  await expect(
    picker.getByRole('button', { name: /^hinweis-klein\.png/ }).locator('[data-test="media-too-small"]'),
  ).toContainText('Zu klein')
  await expect(
    picker.getByRole('button', { name: /^hinweis-gross\.png/ }).locator('[data-test="media-too-small"]'),
  ).toHaveCount(0)
  const tile = picker.getByRole('button', { name: /^hinweis-klein\.png/ })
  await expect(tile).toHaveAccessibleName(/Zu klein/)
  await expect(tile).not.toHaveAccessibleName(/Die Auflösung/)
  await expect(tile).toHaveAccessibleDescription(/Es ist 800 Pixel breit/)
  await picker.getByRole('button', { name: /^hinweis-klein\.png/ }).click()
  await expect(picker.getByRole('button', { name: 'Verwenden', exact: true })).toBeEnabled()
  await picker.getByRole('button', { name: 'Abbrechen', exact: true }).click()

  await fields(page).getByRole('textbox', { name: 'Alternativtext' }).fill('Ein neuer Verlauf')
  await save(page)
})

test('a portrait phone photo is judged by the size it is shown in, right after the upload and after a reload', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'hochformat',
      title: 'Hochformat',
      status: 'draft',
      body: [{ id: 'p1', type: 'image', props: {} }],
    }),
  )
  await page.goto(`/admin/pages/${id}?locale=de`)
  await treeBlock(page, 'Bild').click()
  const photo = await portraitJpeg(page, 1600, 900)
  await fields(page)
    .locator('input[type="file"]')
    .setInputFiles({ name: 'handyfoto.jpg', mimeType: 'image/jpeg', buffer: photo })
  await page.getByRole('dialog', { name: 'Dateien hochladen' }).getByRole('button', { name: '1 hochladen' }).click()
  await expect(hint(page)).toContainText('Es ist 900 Pixel breit')

  await save(page)
  await page.reload()
  await treeBlock(page, 'Bild').click()
  await expect(hint(page)).toContainText('Es ist 900 Pixel breit')
})

test('a picture list marks only the small picture, at its row', async ({ page, adminApi }) => {
  const small = await picture(adminApi, 'liste-klein.png', 400, 300)
  const images = [
    await picture(adminApi, 'liste-a.png', 900, 600),
    small,
    await picture(adminApi, 'liste-b.png', 700, 500),
  ]
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'bildliste',
      title: 'Bildliste',
      status: 'draft',
      body: [{ id: 'g1', type: 'gallery', props: { images } }],
    }),
  )
  await page.goto(`/admin/pages/${id}?locale=de`)
  await treeBlock(page, 'Galerie').click()
  const rows = fields(page)
    .locator('.ui-sort-row')
    .filter({ hasText: /liste-/ })
  const tooSmall = rows.locator('.ui-sort-row__warning').filter({ hasText: 'Die Auflösung' })
  await expect(tooSmall).toHaveCount(1)
  await expect(rows.filter({ hasText: 'liste-klein.png' }).locator('.ui-sort-row__warning')).toContainText(
    'Es ist 400 Pixel breit, der Block zeigt es bis zu 600 Pixel breit.',
  )
  await expect(hint(page)).toHaveCount(0)
})
