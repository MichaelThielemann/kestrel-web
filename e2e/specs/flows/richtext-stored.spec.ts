import type { Locator, Page } from '@playwright/test'
import { idOf, isRecord, type Api } from '../../support/api.ts'
import { save, saveButton, submitSave, treeBlock } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { headerAction } from '../../support/header.ts'

test.use({ storageState: ADMIN_STATE })

const HOURS =
  '<p>Vorab</p><table><tbody><tr><th>Tag</th><th>Halle 1</th></tr><tr><td>Montag</td><td>9 Uhr</td></tr></tbody></table>'
const HARBOUR = '<p><img src="https://example.test/hafen.png" alt="Hafen" /></p><p>Danach</p>'
const HOURS_AS_TEXT = '<p>Vorab</p><p>Tag | Halle 1</p><p>Montag | 9 Uhr</p>'
const QUESTION = 'Gespeicherte Inhalte löschen?'

const field = (page: Page, name: string): Locator => page.locator(`[data-field-key="${name}"]`)
const editorIn = (scope: Locator): Locator => scope.locator('.ProseMirror')
const noticeIn = (scope: Locator): Locator => scope.locator('.ui-richtext__loss')
const question = (page: Page): Locator => page.getByRole('dialog', { name: QUESTION })

async function createTexts(api: Api, slug: string, props: Record<string, unknown>, status = 'draft'): Promise<string> {
  return idOf(
    await api.call('POST', '/pages', {
      locale: 'de',
      slug,
      title: 'Bestand',
      status,
      body: [
        { id: 't1', type: 'texts', props: { short: '<p>Kurz</p>', ...props } },
        { id: 't2', type: 'prose', props: { body: '<p>Ein anderer Block</p>' } },
      ],
    }),
  )
}

async function openTexts(page: Page, id: string): Promise<void> {
  await page.goto(`/admin/pages/${id}?locale=de`)
  await treeBlock(page, 'Mehrere Texte').click()
  await expect(editorIn(field(page, 'first'))).toBeVisible()
}

async function storedProps(api: Api, id: string): Promise<Record<string, unknown>> {
  const { body } = await api.call('GET', `/admin/pages/${id}?locale=de`)
  const block: unknown = Array.isArray(body) ? body[0] : undefined
  return isRecord(block) && isRecord(block.props) ? block.props : {}
}

async function addWord(page: Page, editor: Locator, word = ' neu'): Promise<void> {
  await editor.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(word)
}

test('a stored table opens as rows of text and stays stored until its own text is changed, which a save asks about once', async ({
  page,
  adminApi,
}) => {
  const id = await createTexts(adminApi, 'bestand-block', { first: HOURS, second: '<p>Zweiter</p>' })
  await openTexts(page, id)
  const first = field(page, 'first')
  await expect(editorIn(first).locator('p')).toHaveText(['Vorab', 'Tag | Halle 1', 'Montag | 9 Uhr'])
  await expect(noticeIn(first)).toContainText('Nach einer Änderung an diesem Text entfällt beim Speichern: 1 Tabelle.')
  await expect(noticeIn(first)).toContainText('Die Wörter der Tabelle bleiben, eine Zeile je Absatz.')
  await expect(saveButton(page)).toBeDisabled()

  await addWord(page, editorIn(field(page, 'second')))
  await save(page)
  expect((await storedProps(adminApi, id)).first).toBe(HOURS)

  await addWord(page, editorIn(first))
  await expect(noticeIn(first)).toContainText('Beim Speichern entfällt: 1 Tabelle.')
  await saveButton(page).click()
  await expect(question(page)).toContainText('Mehrere Texte (Position 1) › Erster Text: 1 Tabelle.')
  await expect(question(page)).toContainText('Dabei entfallen keine Wörter.')
  await expect(question(page)).toContainText('Beim Speichern entfällt:')
  await expect(question(page)).toContainText(
    'Die bisherige Fassung steht unter „Versionen“ und lässt sich von dort wiederherstellen.',
  )
  await question(page).getByRole('button', { name: 'Weiter bearbeiten' }).click()
  await expect(question(page)).toBeHidden()
  expect((await storedProps(adminApi, id)).first).toBe(HOURS)

  await editorIn(first).click()
  for (let i = 0; i < 4; i++) await page.keyboard.press('Control+z')
  await expect(noticeIn(first)).toContainText('Nach einer Änderung an diesem Text entfällt beim Speichern: 1 Tabelle.')
  await expect(saveButton(page)).toBeDisabled()

  await addWord(page, editorIn(first))
  await saveButton(page).click()
  await question(page).getByRole('button', { name: 'Löschen und speichern' }).click()
  await expect(saveButton(page)).toHaveText('Gespeichert')
  await expect(noticeIn(first)).toHaveCount(0)
  expect((await storedProps(adminApi, id)).first).toBe(HOURS_AS_TEXT.replace('9 Uhr', '9 Uhr neu'))

  await addWord(page, editorIn(first), ' und mehr')
  await save(page)

  await headerAction(page, 'Versionen')
  const history = page.getByRole('dialog', { name: 'Versionen' })
  await history.getByRole('listbox', { name: 'Versionen, neueste zuerst' }).getByRole('option').last().click()
  await history.getByRole('button', { name: 'Unterschiede' }).click()
  await expect(page.locator('.value-diff').first()).toContainText('Montag | 9 Uhr')
  await expect(page.locator('.value-diff').first()).toContainText('Entfallen: 1 Tabelle.')
})

test('the notice of a changed text is still there when its block is opened again', async ({ page, adminApi }) => {
  const id = await createTexts(adminApi, 'bestand-wieder', { first: HARBOUR })
  await openTexts(page, id)
  await addWord(page, editorIn(field(page, 'first')))
  await treeBlock(page, 'Fließtext').click()
  await treeBlock(page, 'Mehrere Texte').click()
  await expect(noticeIn(field(page, 'first'))).toContainText('Beim Speichern entfällt: 1 Bild („Hafen“).')
})

test('a repeater row and an entry of a collection keep what is stored until their own text is changed', async ({
  page,
  adminApi,
}) => {
  const id = await createTexts(adminApi, 'bestand-zeile', { rows: [{ text: '<p>Zuerst</p>' }, { text: HARBOUR }] })
  await openTexts(page, id)
  const rows = field(page, 'rows').locator('.ProseMirror')
  await addWord(page, rows.first())
  await save(page)
  expect((await storedProps(adminApi, id)).rows).toEqual([{ text: '<p>Zuerst neu</p>' }, { text: HARBOUR }])

  await field(page, 'rows')
    .getByRole('button', { name: /, weitere Aktionen$/ })
    .first()
    .click()
  await page.getByRole('menuitem', { name: 'Löschen' }).click()
  await expect(rows).toHaveCount(1)
  await addWord(page, rows.first())
  await saveButton(page).click()
  await expect(question(page)).toContainText(
    'Mehrere Texte (Position 1) › Zeilen › Zeile 1 › Zeilentext: 1 Bild („Hafen“).',
  )
  await question(page).getByRole('button', { name: 'Löschen und speichern' }).click()
  await expect(saveButton(page)).toHaveText('Gespeichert')
  expect((await storedProps(adminApi, id)).rows).toEqual([{ text: '<p>Danach neu</p>' }])

  const person = idOf(
    await adminApi.call('POST', '/team', {
      locale: 'de',
      name: 'Mira Beispiel',
      status: 'draft',
      bio: HOURS + HARBOUR,
    }),
  )
  const bio = async () => (await adminApi.call('GET', `/admin/team/${person}?locale=de`)).bio
  await page.goto(`/admin/team/${person}?locale=de`)
  await expect(noticeIn(field(page, 'bio'))).toContainText('1 Bild („Hafen“), 1 Tabelle.')
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Mira Muster')
  await saveButton(page).click()
  await expect(saveButton(page)).toHaveText('Gespeichert')
  expect(await bio()).toBe(HOURS + HARBOUR)
  await addWord(page, editorIn(field(page, 'bio')))
  await saveButton(page).click()
  await question(page).getByRole('button', { name: 'Löschen und speichern' }).click()
  await expect(saveButton(page)).toHaveText('Gespeichert')
  expect(await bio()).toBe(`${HOURS_AS_TEXT}<p>Danach neu</p>`)
})

test('a save that asks before it removes content says afterwards, once, what the server corrected in it', async ({
  page,
  adminApi,
}) => {
  const person = idOf(
    await adminApi.call('POST', '/team', { locale: 'de', name: 'Ida Beispiel', status: 'draft', bio: HOURS }),
  )
  const stored = () => adminApi.call('GET', `/admin/team/${person}?locale=de`)
  await page.goto(`/admin/team/${person}?locale=de`)
  const name = page.getByRole('textbox', { name: 'Name', exact: true })
  await name.evaluate((input: HTMLInputElement) => {
    input.value = 'Ida \u0000Muster'
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await addWord(page, editorIn(field(page, 'bio')))
  const said = page.locator('[data-test="editor-corrected"]')

  await saveButton(page).click()
  await question(page).getByRole('button', { name: 'Weiter bearbeiten' }).click()
  await expect(question(page)).toBeHidden()
  await expect(said).toHaveCount(0)
  expect(await stored()).toMatchObject({ name: 'Ida Beispiel', bio: HOURS })

  await saveButton(page).click()
  await question(page).getByRole('button', { name: 'Löschen und speichern' }).click()
  await expect(said).toContainText('Nullzeichen entfernt, es lässt sich nicht speichern.')
  await expect(page.getByText('Nullzeichen entfernt, es lässt sich nicht speichern.')).toHaveCount(1)
  await expect(name).toHaveValue('Ida Muster')
  expect(await stored()).toMatchObject({ name: 'Ida Muster', bio: `${HOURS_AS_TEXT.slice(0, -4)} neu</p>` })
})

test('saving from the full screen asks above it and leaves it open when the content is to stay', async ({
  page,
  adminApi,
}) => {
  const id = await createTexts(adminApi, 'bestand-vollbild', { first: HOURS })
  await openTexts(page, id)
  await field(page, 'first').getByRole('button', { name: 'Vollbild' }).click()
  const sheet = page.getByRole('dialog', { name: 'Erster Text' })
  await addWord(page, editorIn(sheet))
  await expect(noticeIn(sheet)).toContainText('Beim Speichern entfällt: 1 Tabelle.')
  await sheet.locator('.ui-save-button__button:not([inert] *)').click()
  await question(page).getByRole('button', { name: 'Weiter bearbeiten' }).click()
  await expect(question(page)).toBeHidden()
  await expect(sheet).toBeVisible()
  expect((await storedProps(adminApi, id)).first).toBe(HOURS)
})

test('the save shows as running while the versions are read, and asks without a promise when they do not answer', async ({
  page,
  adminApi,
}) => {
  const id = await createTexts(adminApi, 'bestand-versionen', { first: HOURS })
  await openTexts(page, id)
  const first = editorIn(field(page, 'first'))
  await addWord(page, first)
  await page.route(
    (url) => url.pathname.endsWith(`/admin/pages/${id}/revisions`),
    () => {},
  )
  await saveButton(page).click()
  await expect(saveButton(page)).toHaveText('Speichert\u00a0…')
  await expect(first).toHaveAttribute('contenteditable', 'true')
  await expect(question(page)).toContainText('Erster Text: 1 Tabelle.')
  await expect(question(page)).not.toContainText('Fassung')
  await question(page).getByRole('button', { name: 'Weiter bearbeiten' }).click()
  await expect(saveButton(page)).toBeFocused()
  await expect(saveButton(page)).toHaveText('Speichern')
})

test('publishing asks as well, and a change of another block does not', async ({ page, adminApi }) => {
  const id = await createTexts(adminApi, 'bestand-live', { first: HOURS })
  await openTexts(page, id)
  await addWord(page, editorIn(field(page, 'first')))
  await headerAction(page, 'Veröffentlichen')
  await expect(question(page)).toContainText('Beim Veröffentlichen entfällt:')
  await expect(question(page).getByRole('button', { name: 'Löschen und veröffentlichen' })).toBeVisible()
  await question(page).getByRole('button', { name: 'Weiter bearbeiten' }).click()
  await expect(question(page)).toBeHidden()
  expect((await adminApi.call('GET', `/admin/pages/${id}?locale=de`)).status).toBe('draft')
  await page.reload()
  await treeBlock(page, 'Fließtext').click()
  await addWord(page, page.locator('.ProseMirror').first())
  expect((await submitSave(page)).status()).toBeLessThan(300)
  expect((await storedProps(adminApi, id)).first).toBe(HOURS)
})

test('a picture-only row that got words is known again while another row is deleted, also after a save', async ({
  page,
  adminApi,
}) => {
  const picture = '<p><img src="https://example.test/hafen.png" alt="Hafen" /></p>'
  const id = await createTexts(adminApi, 'bestand-bildzeile', {
    rows: [{ text: '<p>Zuerst</p>' }, { text: picture }, { text: '<p>Am Tor</p>' }],
  })
  await openTexts(page, id)
  const rows = field(page, 'rows').locator('.ProseMirror')
  await addWord(page, rows.first())
  await save(page)
  await rows.nth(1).click()
  await page.keyboard.type('Am Tor bei Nacht')
  await field(page, 'rows')
    .getByRole('button', { name: /, weitere Aktionen$/ })
    .nth(2)
    .click()
  await page.getByRole('menuitem', { name: 'Löschen' }).click()
  await expect(rows).toHaveCount(2)
  await saveButton(page).click()
  await expect(question(page).getByRole('listitem')).toHaveText([
    'Mehrere Texte (Position 1) › Zeilen › Zeile 2 › Zeilentext: 1 Bild („Hafen“).',
  ])
})

const rowTexts = (page: Page): Locator => field(page, 'rows').locator('.ProseMirror')

async function deleteRow(page: Page, index: number): Promise<void> {
  const left = (await rowTexts(page).count()) - 1
  await field(page, 'rows')
    .getByRole('button', { name: /, weitere Aktionen$/ })
    .nth(index)
    .click()
  await page.getByRole('menuitem', { name: 'Löschen' }).click()
  await expect(rowTexts(page)).toHaveCount(left)
}

async function expectAsked(page: Page, row: number): Promise<void> {
  await expect(noticeIn(field(page, 'rows'))).toContainText('Beim Speichern entfällt: 1 Tabelle.')
  await saveButton(page).click()
  await expect(question(page).getByRole('listitem')).toHaveText([
    `Mehrere Texte (Position 1) › Zeilen › Zeile ${row} › Zeilentext: 1 Tabelle.`,
  ])
  await question(page).getByRole('button', { name: 'Weiter bearbeiten' }).click()
  await expect(question(page)).toBeHidden()
}

test('a row edited and deleted is asked about again once an undo brings it back, also while its block is not open', async ({
  page,
  adminApi,
}) => {
  const id = await createTexts(adminApi, 'bestand-zurueck', { rows: [{ text: '<p>Zuerst</p>' }, { text: HOURS }] })
  await openTexts(page, id)
  await addWord(page, rowTexts(page).nth(1))
  await deleteRow(page, 1)
  await headerAction(page, 'Rückgängig')
  await expect(rowTexts(page)).toHaveCount(2)
  await expectAsked(page, 2)

  await deleteRow(page, 1)
  await treeBlock(page, 'Fließtext').click()
  await headerAction(page, 'Rückgängig')
  await treeBlock(page, 'Mehrere Texte').click()
  await expect(rowTexts(page)).toHaveCount(2)
  await expectAsked(page, 2)
})

test('a restored draft without the first row asks about the content of the second', async ({ page, adminApi }) => {
  const id = await createTexts(adminApi, 'bestand-sicherung', { rows: [{ text: '<p>Zuerst</p>' }, { text: HOURS }] })
  await openTexts(page, id)
  await addWord(page, rowTexts(page).nth(1))
  await deleteRow(page, 0)
  await page.waitForTimeout(1500)
  page.once('dialog', (dialog) => void dialog.accept())
  await page.reload()
  await treeBlock(page, 'Mehrere Texte').click()
  await expect(rowTexts(page)).toHaveCount(2)
  await page.getByRole('button', { name: 'Wiederherstellen', exact: true }).click()
  await expect(rowTexts(page)).toHaveCount(1)
  await expectAsked(page, 1)
})

test('the question names every place, also many of them, and what follows from a lost anchor', async ({
  page,
  adminApi,
}) => {
  const id = await createTexts(adminApi, 'bestand-viele', {
    rows: Array.from({ length: 8 }, (_, i) => ({ text: `<p id="teil-${i + 1}">Teil ${i + 1}</p>` })),
  })
  await openTexts(page, id)
  await field(page, 'rows').getByRole('button', { name: 'Alle aufklappen' }).click()
  const rows = field(page, 'rows').locator('.ProseMirror:visible')
  await expect(rows).toHaveCount(8)
  for (let i = 0; i < 8; i++) await addWord(page, rows.nth(i))
  await saveButton(page).click()
  await expect(question(page).getByRole('listitem')).toHaveCount(8)
  await expect(question(page).getByRole('listitem').last()).toHaveText(
    'Mehrere Texte (Position 1) › Zeilen › Zeile 8 › Zeilentext: 1 Anker.',
  )
  await expect(question(page).getByText('Links zu entfallenen Ankern springen nicht mehr.')).toHaveCount(1)
  await question(page).getByRole('button', { name: 'Löschen und speichern' }).click()
  await expect(saveButton(page)).toHaveText('Gespeichert')
})
