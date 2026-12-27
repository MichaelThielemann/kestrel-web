import type { Locator, Page } from '@playwright/test'
import { type Api, idOf, isRecord } from '../../support/api.ts'
import { save, treeBlock } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { gradientPng } from '../../support/png.ts'

test.use({ storageState: ADMIN_STATE })

async function galleryFields(page: Page, pageId: string): Promise<Locator> {
  await page.goto(`/admin/pages/${pageId}?locale=de`)
  await treeBlock(page, 'Galerie').click()
  return page.getByRole('region', { name: 'Block-Felder' })
}

async function moveDownByKeyboard(fields: Locator, label: string): Promise<void> {
  const grip = fields.getByRole('button', { name: `${label} verschieben` })
  await grip.focus()
  await grip.press('Space')
  await expect(fields.getByRole('status').filter({ hasText: `${label} angehoben` })).toHaveCount(1)
  await grip.page().keyboard.press('ArrowDown')
  await grip.page().keyboard.press('Space')
  await expect(fields.getByRole('status').filter({ hasText: `${label} an Position 2 von` })).toHaveCount(1)
}

async function galleryProps(adminApi: Api, pageId: string): Promise<Record<string, unknown>> {
  const stored = await adminApi.call('GET', `/pages/${pageId}?locale=de`)
  const body = Array.isArray(stored.body) ? stored.body : []
  const block: unknown = body[0]
  return isRecord(block) && isRecord(block.props) ? block.props : {}
}

test('a sortable choice keeps the order set by keyboard after save and reload', async ({ page, adminApi }) => {
  const pageId = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'teilen-reihenfolge',
      title: 'Teilen-Reihenfolge',
      status: 'published',
      body: [{ id: 'g1', type: 'gallery', props: { share: ['mail', 'print', 'link'] } }],
    }),
  )

  const fields = await galleryFields(page, pageId)
  const list = fields.getByRole('list', { name: 'Teilen-Schaltflächen' })
  await expect(list.getByRole('listitem')).toHaveText([/E-Mail/, /Drucken/, /Link kopieren/])
  await moveDownByKeyboard(fields, 'E-Mail')
  await expect(list.getByRole('listitem')).toHaveText([/Drucken/, /E-Mail/, /Link kopieren/])
  await save(page)
  expect((await galleryProps(adminApi, pageId)).share).toEqual(['print', 'mail', 'link'])

  await page.reload()
  const reloaded = await galleryFields(page, pageId)
  await expect(reloaded.getByRole('list', { name: 'Teilen-Schaltflächen' }).getByRole('listitem')).toHaveText([
    /Drucken/,
    /E-Mail/,
    /Link kopieren/,
  ])
})

test('a multiple media field keeps the order set by keyboard after save and reload', async ({ page, adminApi }) => {
  const first = idOf(await adminApi.upload('galerie-eins.png', gradientPng(160, 120, [20, 60, 200], [200, 200, 20])))
  const second = idOf(await adminApi.upload('galerie-zwei.png', gradientPng(160, 120, [200, 20, 60], [20, 200, 200])))
  const third = idOf(await adminApi.upload('galerie-drei.png', gradientPng(160, 120, [60, 200, 20], [200, 20, 200])))
  const pageId = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'galerie-reihenfolge',
      title: 'Galerie-Reihenfolge',
      status: 'published',
      body: [{ id: 'g1', type: 'gallery', props: { images: [first, second, third] } }],
    }),
  )

  const fields = await galleryFields(page, pageId)
  const list = fields.getByRole('list', { name: 'Bilder' })
  await expect(list.getByRole('listitem')).toHaveText([/galerie-eins\.png/, /galerie-zwei\.png/, /galerie-drei\.png/])
  await moveDownByKeyboard(fields, 'galerie-eins.png')
  await expect(list.getByRole('listitem')).toHaveText([/galerie-zwei\.png/, /galerie-eins\.png/, /galerie-drei\.png/])
  await save(page)
  expect((await galleryProps(adminApi, pageId)).images).toEqual([second, first, third])

  await page.reload()
  const reloaded = await galleryFields(page, pageId)
  await expect(reloaded.getByRole('list', { name: 'Bilder' }).getByRole('listitem')).toHaveText([
    /galerie-zwei\.png/,
    /galerie-eins\.png/,
    /galerie-drei\.png/,
  ])
})
