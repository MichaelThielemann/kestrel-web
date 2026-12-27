import type { Page } from '@playwright/test'
import { idOf, isRecord, type Api } from '../../support/api.ts'
import { saveButton } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { storeBlocks } from '../../support/stored-values.ts'

test.use({ storageState: ADMIN_STATE })

const TEXTS = { id: 't1', type: 'texts', props: { short: '<p>Kurz</p>', first: '<p>Erster</p>' } }
const GONE_ID = '00000000-0000-4000-8000-0000000000ff'

const above = (page: Page) =>
  page
    .locator('.editor__limits', { hasText: 'Beim Speichern entfallen 2 Angaben' })
    .or(page.locator('.editor__limits', { hasText: 'entfallen beim Speichern 2 Angaben' }))
const question = (page: Page) => page.getByRole('dialog', { name: 'Gespeicherte Inhalte löschen?' })

async function createReferring(api: Api, slug: string): Promise<{ id: string; department: string }> {
  const department = idOf(await api.call('POST', '/departments', { locale: 'de', name: 'Technik' }))
  const id = idOf(
    await api.call('POST', '/pages', { locale: 'de', slug, title: 'Verweise', status: 'draft', body: [TEXTS] }),
  )
  storeBlocks(id, [{ ...TEXTS, props: { ...TEXTS.props, kicker: department, badge: GONE_ID } }])
  return { id, department }
}

async function typeIntoFirst(page: Page): Promise<void> {
  await page
    .locator('.block-tree__row')
    .getByRole('button', { name: /^Mehrere Texte/ })
    .click()
  await page.locator('[data-field-key="first"] .ProseMirror').first().click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' neu')
}

test('an entry behind a value whose field is gone is named by kind and title, and one that is not there is said to be missing', async ({
  page,
  context,
  adminApi,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const { id } = await createReferring(adminApi, 'verweis-auf-eintrag')
  await page.goto(`/admin/pages/${id}?locale=de`)
  await expect(above(page)).toContainText('Kicker (Abteilung: Technik)')
  await expect(above(page)).toContainText('Badge (Ziel nicht gefunden)')

  await typeIntoFirst(page)
  const notice = page.locator('.block-fields .stray-values').first()
  await expect(notice).toContainText('Abteilung: Technik')
  await expect(notice.getByRole('button', { name: 'Badge kopieren' })).toHaveCount(0)
  await notice.getByRole('button', { name: 'Kicker kopieren' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Technik')

  await saveButton(page).click()
  await expect(question(page)).toContainText('Kicker (Abteilung: Technik)')
  await expect(question(page)).toContainText('Badge (Ziel nicht gefunden)')
})

test('an account that cannot list a collection is told nothing about what was not found, and the notice keeps its height when the titles arrive', async ({
  page,
  adminApi,
}) => {
  const { id } = await createReferring(adminApi, 'verweis-ohne-leserecht')
  await page.route('**/api/admin/schema', async (route) => {
    const response = await route.fetch()
    const schema: unknown = await response.json()
    const collections = isRecord(schema) && Array.isArray(schema.collections) ? schema.collections : []
    for (const collection of collections)
      if (isRecord(collection) && collection.name === 'team' && isRecord(collection.capabilities))
        delete collection.capabilities.listAll
    await route.fulfill({ response, json: schema })
  })
  let release: () => void = () => undefined
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/admin/departments?*', async (route) => {
    await held
    await route.continue()
  })
  await page.goto(`/admin/pages/${id}?locale=de`)
  await expect(above(page)).toContainText('Kicker (Datei oder Eintrag)')
  const height = (await above(page).boundingBox())?.height
  release()
  await expect(above(page)).toContainText('Kicker (Abteilung: Technik)')
  await expect(above(page)).toContainText('Badge (Datei oder Eintrag)')
  await expect(above(page)).not.toContainText('nicht gefunden')
  expect((await above(page).boundingBox())?.height).toBe(height)
})
