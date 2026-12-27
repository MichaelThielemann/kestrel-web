import type { Locator, Page } from '@playwright/test'
import { idOf, isRecord, type Api } from '../../support/api.ts'
import { violations } from '../../support/axe.ts'
import { save, saveButton, submitSave } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const shots = process.env.KESTREL_E2E_SHOTS

async function shoot(page: Page, name: string, shown?: Locator): Promise<void> {
  if (!shots) return
  for (const scheme of ['light', 'dark'] as const) {
    for (const [device, size] of [
      ['desktop', { width: 1440, height: 900 }],
      ['phone', { width: 390, height: 844 }],
    ] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await page.setViewportSize(size)
      await shown?.scrollIntoViewIfNeeded()
      await page.screenshot({ path: `${shots}/${name}-${device}-${scheme}.png` })
    }
  }
  await page.emulateMedia({ colorScheme: 'light' })
  await page.setViewportSize({ width: 1440, height: 900 })
}

async function openRules(page: Page, adminApi: Api, slug: string, stored?: Record<string, unknown>) {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug,
      title: 'Regeln',
      status: 'draft',
      body: [{ id: 'g1', type: 'bounds', props: {} }],
    }),
  )
  if (stored) {
    await page.route(`**/api/admin/pages/${id}?*`, async (route) => {
      const response = await route.fetch()
      const entry: unknown = await response.json()
      await route.fulfill({
        response,
        json: { ...(isRecord(entry) ? entry : {}), body: [{ id: 'g1', type: 'bounds', props: stored }] },
      })
    })
  }
  await page.goto(`/admin/pages/${id}?locale=de`)
  await page.locator('.block-tree__node-label').filter({ hasText: 'Begrenzte Felder' }).click()
  const field = (key: string) => page.locator(`.block-fields [data-field-key="${key}"]`)
  await expect(field('code')).toBeVisible()
  return { id, field, notice: page.locator('.editor__limits-alert') }
}

test("a rule is named at its field once it is left, refuses the save, and the pattern engine runs under the admin's CSP", async ({
  page,
  adminApi,
}) => {
  const { field } = await openRules(page, adminApi, 'regeln-eingabe')
  await expect(field('code')).toContainText('Zwei Großbuchstaben und vier Ziffern')
  await expect(field('extra')).toHaveCount(0)
  await field('code').locator('input').fill('AB12')
  await expect(field('extra')).toBeVisible()
  await field('contact').locator('input').fill('   ')
  await field('code').locator('input').focus()
  await expect(field('contact').locator('.ui-field__warning .ui-message-lines__message')).toHaveText(
    'Dieser Inhalt besteht nur aus Leerzeichen und Umbrüchen.',
  )
  await expect(field('contact').locator('.ui-field__warning .fix-line')).toHaveText(
    'Lösung: Text eingeben oder das Feld leeren.',
  )
  await field('contact').locator('input').fill('niemand')
  await field('price').locator('input').focus()
  await expect(field('contact').locator('.ui-field__warning .ui-message-lines__message')).toHaveText(
    'Das ist keine gültige E-Mail-Adresse.',
  )
  await expect(field('code').locator('.ui-field__warning .ui-message-lines__message')).toHaveText(
    'Dieser Text hat nicht die erlaubte Form. Erlaubt: Zwei Großbuchstaben und vier Ziffern.',
  )
  await shoot(page, 'rules-left', field('extra'))
  await field('line').locator('input').fill('Zwölf Zeichen')
  await field('price').locator('input').focus()
  await shoot(page, 'length-beside-rules', field('line'))
  await field('line').locator('input').fill('')
  await field('contact').locator('input').fill('   ')
  await field('price').locator('input').focus()
  await shoot(page, 'rule-no-white-space', field('contact'))
  await field('contact').locator('input').fill('niemand')
  await saveButton(page).click()
  await expect(page.locator('.editor__error')).toBeVisible()
  await expect(field('contact').locator('.ui-field__error')).toBeVisible()
  await shoot(page, 'rules-refused', field('extra'))
  expect(await violations(page)).toEqual([])
  await field('contact').locator('input').fill('wer@example.org')
  await field('code').locator('input').fill('AB1234')
  await save(page)
})

test('stored values that break a rule are named above the editor with a way to each, and do not hold up another change', async ({
  page,
  adminApi,
}) => {
  const { field, notice } = await openRules(page, adminApi, 'regeln-gespeichert', { contact: 'niemand', code: 'xy' })
  await expect(notice.getByRole('link')).toHaveText([
    'Begrenzte Felder (Position 1) › Kontakt',
    'Begrenzte Felder (Position 1) › Kennung',
  ])
  await shoot(page, 'rules-stored')
  expect(await violations(page)).toEqual([])
  await notice.getByRole('link').nth(1).click()
  await expect(field('code').locator('input')).toBeFocused()
  await page.locator('.block-tree__root').click()
  await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('Neue Überschrift')
  const answer = await submitSave(page)
  expect(answer.status()).toBeLessThan(300)
})

test('a pattern rule in a row of a list, and a server refusal of one, are named with a way out', async ({
  page,
  adminApi,
}) => {
  const { field } = await openRules(page, adminApi, 'regeln-zeile')
  const marks = field('marks')
  await marks.getByRole('button', { name: 'Zeile hinzufügen' }).click()
  await marks.getByRole('textbox', { name: 'Kennung' }).fill('ab')
  await field('price').locator('input').focus()
  await expect(marks.locator('.ui-field__warning')).toContainText('Dieser Text hat nicht die erlaubte Form.')
  await shoot(page, 'rules-row', marks)
  await marks.getByRole('textbox', { name: 'Kennung' }).fill('AB')
  await field('code').locator('input').fill('AB1234')
  await page.route('**/api/pages/*', async (route) => {
    if (route.request().method() === 'GET') return route.fallback()
    await route.fulfill({
      status: 400,
      json: {
        error: 'refused',
        code: 'VALIDATION',
        retryable: false,
        step: 'validate.check:pages.body',
        details: {
          problems: [
            {
              path: '/0/props/code',
              message: 'must have the form its pattern allows (rule pattern, place 1 in the list)',
            },
          ],
        },
      },
    })
  })
  await saveButton(page).click()
  await expect(field('code').locator('.ui-field__error .fix-line')).toHaveText(
    'Lösung: Den Text so ändern, wie es im Hinweis am Feld steht.',
  )
  await shoot(page, 'pattern-refused', field('code'))
})

test('a form with a condition on a pattern says why it cannot be shown where the engine does not load', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'regeln-ohne-motor',
      title: 'Regeln',
      status: 'draft',
      body: [{ id: 'g1', type: 'bounds', props: {} }],
    }),
  )
  const chunks: string[] = []
  await page.route('**/_nuxt/**/*.js', async (route) => {
    const response = await route.fetch()
    const source = await response.text()
    if (!source.includes('error parsing regexp')) return route.fulfill({ response, body: source })
    chunks.push(route.request().url())
    return route.abort()
  })
  await page.goto(`/admin/pages/${id}?locale=de`)
  await expect(page.locator('.ui-alert')).toContainText(
    'Dieses Formular kann nicht angezeigt werden, weil ein Teil der Verwaltung nicht geladen wurde.',
  )
  await expect(page.locator('.ui-alert .fix-line')).toHaveText('Lösung: Die Seite neu laden.')
  await expect(page.locator('form.editor')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Veröffentlichen' })).toHaveCount(0)
  expect(chunks).toHaveLength(1)
  await shoot(page, 'engine-failed')
})
