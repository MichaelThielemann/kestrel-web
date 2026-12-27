import type { Locator, Page } from '@playwright/test'
import { idOf, type Api } from '../../support/api.ts'
import { save, saveButton } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { storeBlocks } from '../../support/stored-values.ts'

test.use({ storageState: ADMIN_STATE })

const textsOf = (id: string, first: string, row: string) => ({
  id,
  type: 'texts',
  props: { short: '<p>Kurz</p>', first, rows: [{ text: row }] },
})
const OLD = textsOf(
  't1',
  '<p style="text-align: center">Abfahrt</p><script>track()</script>',
  '<p>Fahrplan</p><iframe src="https://video.example/7"></iframe>',
)
const OTHER = textsOf('t2', '<p>Ankunft</p>', '<p>Kai</p>')

const field = (page: Page, name: string): Locator => page.locator(`[data-field-key="${name}"]`)
const question = (page: Page): Locator => page.getByRole('dialog', { name: 'Gespeicherte Inhalte löschen?' })
const treeRow = (page: Page, position: number): Locator =>
  page
    .locator('.block-tree__row')
    .getByRole('button', { name: /^Mehrere Texte/ })
    .nth(position - 1)

async function createPage(api: Api, slug: string): Promise<string> {
  const id = idOf(
    await api.call('POST', '/pages', { locale: 'de', slug, title: 'Hafen', status: 'draft', body: [OTHER] }),
  )
  storeBlocks(id, [OLD, OTHER])
  return id
}

const bodyOf = async (api: Api, id: string): Promise<unknown> =>
  (await api.call('GET', `/admin/pages/${id}?locale=de`)).body

test('content that is not allowed in texts is named, stays stored while other fields are saved and goes only after a question', async ({
  page,
  adminApi,
}) => {
  const id = await createPage(adminApi, 'alte-texte')
  await page.goto(`/admin/pages/${id}?locale=de`)
  const notice = page.locator('.editor__limits', { hasText: 'weil sie dort nicht erlaubt sind' })
  await expect(notice).toContainText('Nach einer Änderung an den Blöcken entfallen beim Speichern Inhalte aus 2 Texten')
  await expect(notice).toContainText(/Mehrere Texte \(Position 1\).*Ausrichtung, 1\u00a0Skript/)
  await expect(notice).toContainText('https://video.example/7')
  await expect(saveButton(page)).toBeDisabled()

  await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('Hafen am Morgen')
  await save(page)
  expect(await bodyOf(adminApi, id)).toEqual([OLD, OTHER])

  await treeRow(page, 2).click()
  await field(page, 'first').locator('.ProseMirror').click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' neu')
  await expect(notice).not.toContainText('Nach einer Änderung')
  await saveButton(page).click()
  await expect(question(page)).toContainText(
    'Diese Inhalte sind in Texten nicht erlaubt. Die bisherige Fassung lässt sich danach nicht wiederherstellen.',
  )
  await expect(question(page)).toContainText('1\u00a0eingebetteter Inhalt (https://video.example/7)')
  await question(page).getByRole('button', { name: 'Weiter bearbeiten' }).click()
  await expect(question(page)).toBeHidden()
  expect(await bodyOf(adminApi, id)).toEqual([OLD, OTHER])

  await saveButton(page).click()
  await question(page).getByRole('button', { name: 'Löschen und speichern' }).click()
  await expect(saveButton(page)).toHaveText('Gespeichert')
  await expect(notice).toHaveCount(0)
  await expect(page.locator('[data-test="editor-corrected"]')).toContainText('Ausrichtung, 1\u00a0Skript gelöscht.')
  expect(await bodyOf(adminApi, id)).toEqual([
    textsOf('t1', '<p>Abfahrt</p>', '<p>Fahrplan</p>'),
    textsOf('t2', '<p>Ankunft neu</p>', '<p>Kai</p>'),
  ])
})
