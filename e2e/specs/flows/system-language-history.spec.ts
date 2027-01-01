import type { Page } from '@playwright/test'
import { isRecord } from '../../support/api.ts'
import { saveButton } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const GERMAN = 'Kestrel Beispiel'
const ENGLISH = 'Kestrel Example'

const question = (page: Page) => page.getByRole('dialog', { name: /^Änderungen an „.+“ verwerfen\?$/ })
const titleField = (page: Page) => page.getByRole('textbox', { name: 'Website-Titel' })
const languages = (page: Page) => page.getByRole('group', { name: 'Inhaltssprache' })

async function expectLanguage(page: Page, locale: 'de' | 'en', title: string): Promise<void> {
  await expect(page).toHaveURL(new RegExp(`[?&]locale=${locale}(&|$)`))
  await expect(titleField(page)).toHaveValue(title)
  await expect(languages(page).locator('[aria-current="true"]')).toHaveText(locale.toUpperCase())
}

async function savedInto(page: Page): Promise<string[]> {
  const sent: string[] = []
  await page.route(
    (url) => url.pathname === '/api/settings',
    async (route) => {
      if (route.request().method() === 'GET') return route.continue()
      const body: unknown = route.request().postDataJSON()
      sent.push(isRecord(body) ? `${String(body.locale)}: ${String(body.title)}` : '')
      await route.fulfill({ status: 400, json: { error: 'refused', code: 'VALIDATION', retryable: false } })
    },
  )
  return sent
}

test('back and forward between two languages of a system single show and save the language of the address', async ({
  page,
}) => {
  const sent = await savedInto(page)
  await page.goto('/admin/settings?locale=de')
  await expectLanguage(page, 'de', GERMAN)
  await languages(page).getByRole('link', { name: 'EN bearbeiten' }).click()
  await expectLanguage(page, 'en', ENGLISH)

  await page.goBack()
  await expectLanguage(page, 'de', GERMAN)
  await page.goForward()
  await expectLanguage(page, 'en', ENGLISH)
  await page.goBack()
  await expectLanguage(page, 'de', GERMAN)

  await titleField(page).fill('Neuer Titel')
  await saveButton(page).click()
  await expect.poll(() => sent).toEqual(['de: Neuer Titel'])
})

test('going back with unsaved input asks: keeping it stays in that language, discarding it removes it', async ({
  page,
}) => {
  await page.goto('/admin/settings?locale=de')
  await expectLanguage(page, 'de', GERMAN)
  await languages(page).getByRole('link', { name: 'EN bearbeiten' }).click()
  await expectLanguage(page, 'en', ENGLISH)
  await titleField(page).fill('Unsaved title')

  await page.goBack()
  await question(page).getByRole('button', { name: 'Weiter bearbeiten' }).click()
  await expectLanguage(page, 'en', 'Unsaved title')

  await page.goBack()
  await question(page).getByRole('button', { name: 'Änderungen verwerfen' }).click()
  await expectLanguage(page, 'de', GERMAN)
  await expect(page.getByRole('button', { name: /^(Speichern|Gespeichert)$/ })).toBeDisabled()

  await page.goForward()
  await expectLanguage(page, 'en', ENGLISH)
})
