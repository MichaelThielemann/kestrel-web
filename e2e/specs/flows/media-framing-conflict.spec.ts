import type { Page } from '@playwright/test'
import { idOf, isRecord, until, type Api } from '../../support/api.ts'
import { violations } from '../../support/axe.ts'
import { treeBlock } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { gradientPng } from '../../support/png.ts'

test.use({ storageState: ADMIN_STATE })

async function uploadFramed(api: Api, filename: string, color: [number, number, number]): Promise<string> {
  const id = idOf(await api.upload(filename, gradientPng(1200, 700, color, [240, 240, 240])))
  await until(`the variants of ${filename}`, async () => {
    const item = await api.call('GET', `/media/${id}`)
    return (Array.isArray(item.variants) ? item.variants : []).some(
      (variant) => isRecord(variant) && variant.size === 'avatar' && variant.state === 'done',
    )
  })
  return id
}

async function framingOf(api: Api, id: string): Promise<{ focus: unknown; crops: string[]; updatedAt: unknown }> {
  const item = await api.call('GET', `/media/${id}`)
  const framing = isRecord(item.framing) ? item.framing : {}
  return {
    focus: framing.focus,
    crops: isRecord(framing.crops) ? Object.keys(framing.crops) : [],
    updatedAt: framing.updatedAt,
  }
}

async function openFromLibrary(page: Page, filename: string) {
  await page.goto('/admin/media')
  await page.getByRole('button', { name: new RegExp(`^${filename.replace('.', '\\.')}`) }).dblclick()
  await page.getByRole('dialog', { name: filename }).getByRole('button', { name: 'Zuschneiden' }).click()
  const editor = page.getByRole('dialog', { name: `Ausschnitt: ${filename}` })
  await expect(editor.getByRole('tab', { name: /^Fokus/ })).toBeFocused()
  return editor
}

async function setFocusByKeyboard(page: Page, editor: ReturnType<Page['getByRole']>): Promise<void> {
  await editor.getByRole('group', { name: 'Fokusbereich des Bildes' }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Shift+ArrowRight')
}

test('two sessions that change different places of one image from the media library both keep their change', async ({
  page,
  browser,
  baseURL,
  adminApi,
  csp,
}) => {
  const id = await uploadFramed(adminApi, 'conflict-places.png', [30, 90, 200])
  const first = await openFromLibrary(page, 'conflict-places.png')

  const other = await browser.newContext({ baseURL, storageState: ADMIN_STATE, locale: 'de-DE' })
  csp.context(other)
  const otherPage = await other.newPage()
  const second = await openFromLibrary(otherPage, 'conflict-places.png')
  await second.getByRole('tab', { name: /^1:1/ }).click()
  await second.getByRole('group', { name: 'Ausschnitt für 1:1' }).focus()
  await otherPage.keyboard.press('+')
  await second.getByRole('button', { name: 'Speichern' }).press('Enter')
  await expect(second).toBeHidden()
  await other.close()

  await setFocusByKeyboard(page, first)
  await first.getByRole('button', { name: 'Speichern' }).press('Enter')
  await expect(first).toBeHidden()

  const stored = await framingOf(adminApi, id)
  expect(stored.focus).not.toBeNull()
  expect(stored.crops).toEqual(['1:1'])
})

test('the same place changed elsewhere is compared and chosen by keyboard at the image of a media field', async ({
  page,
  adminApi,
}) => {
  const id = await uploadFramed(adminApi, 'conflict-field.png', [200, 90, 30])
  const pageId = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'feldkonflikt',
      title: 'Feldkonflikt',
      status: 'draft',
      body: [{ id: 'g1', type: 'image', props: { image: id, alt: 'Ein oranger Verlauf' } }],
    }),
  )

  await page.goto(`/admin/pages/${pageId}?locale=de`)
  await treeBlock(page, 'Bild').click()
  await page.getByRole('button', { name: 'conflict-field.png zuschneiden' }).click()
  const editor = page.getByRole('dialog', { name: 'Ausschnitt: conflict-field.png' })
  await expect(editor.getByRole('tab', { name: /^Fokus/ })).toBeFocused()
  await setFocusByKeyboard(page, editor)

  const { updatedAt } = await framingOf(adminApi, id)
  await adminApi.call(
    'PUT',
    `/media/${id}/framing?expectedUpdatedAt=${typeof updatedAt === 'number' ? updatedAt : 0}`,
    { focus: { x: 0, y: 0, w: 0.2, h: 0.2 } },
  )

  await editor.getByRole('button', { name: 'Speichern' }).press('Enter')
  const conflict = page.getByRole('dialog', { name: 'Inzwischen geändert' })
  await expect(conflict).toBeVisible()
  await expect(conflict.getByRole('img')).toHaveCount(0)
  await expect(conflict.locator('.media-crop-preview img')).toHaveCount(2)
  expect(await violations(page)).toEqual([])

  await page.keyboard.press('Escape')
  await expect(conflict).toBeHidden()
  await expect(editor).toBeVisible()
  await expect(editor.getByText('Erneut speichern und jeweils eine Fassung wählen.').first()).toBeVisible()
  await expect(editor.getByRole('button', { name: 'Speichern' })).toBeFocused()

  await page.keyboard.press('Enter')
  await expect(conflict).toBeVisible()
  await conflict.getByRole('button', { name: 'Ihre Fassung' }).press('Enter')
  await conflict.getByRole('button', { name: 'Übernehmen und speichern' }).press('Enter')
  await expect(conflict).toBeHidden()
  await expect(editor).toBeHidden()
  await expect(page.getByRole('button', { name: 'conflict-field.png zuschneiden' })).toBeFocused()

  const stored = await framingOf(adminApi, id)
  expect(stored.focus).toEqual({ x: 0.35, y: 0.25, w: 0.5, h: 0.5 })
})

test('a picture replaced by one of another ratio while its crop is edited is compared and saved fitted', async ({
  page,
  adminApi,
}) => {
  const id = await uploadFramed(adminApi, 'conflict-replaced.png', [40, 140, 80])
  await adminApi.call('PUT', `/media/${id}/framing?expectedUpdatedAt=0`, {
    crops: { '1:1': { x: 0, y: 0, w: 700 / 1200, h: 1 } },
  })
  const editor = await openFromLibrary(page, 'conflict-replaced.png')
  await editor.getByRole('tab', { name: /^1:1/ }).click()
  await editor.getByRole('group', { name: 'Ausschnitt für 1:1' }).focus()
  await page.keyboard.press('+')

  const form = new FormData()
  form.append(
    'file',
    new Blob([new Uint8Array(gradientPng(700, 1200, [40, 40, 40], [240, 240, 240]))], { type: 'image/png' }),
    'conflict-replaced.png',
  )
  await adminApi.call('PUT', `/media/${id}/file`, undefined, form)

  await editor.getByRole('button', { name: 'Speichern' }).press('Enter')
  const conflict = page.getByRole('dialog', { name: 'Inzwischen geändert' })
  await expect(conflict).toContainText('wurde inzwischen durch ein anderes Bild ersetzt.')
  expect(await violations(page)).toEqual([])
  await conflict.getByRole('button', { name: 'Ihre Fassung' }).press('Enter')
  await conflict.getByRole('button', { name: 'Übernehmen und speichern' }).press('Enter')
  await expect(editor).toBeHidden()

  const item = await adminApi.call('GET', `/media/${id}`)
  const framing = isRecord(item.framing) ? item.framing : {}
  const crop = isRecord(framing.crops) && isRecord(framing.crops['1:1']) ? framing.crops['1:1'] : {}
  expect((Number(crop.w) * 700) / (Number(crop.h) * 1200)).toBeCloseTo(1, 2)
})
