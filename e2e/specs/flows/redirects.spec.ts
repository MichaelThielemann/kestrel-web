import type { Page } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { submitSave } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { ringCut } from '../../support/focus-ring.ts'

test.use({ storageState: ADMIN_STATE })

test('a redirect source under a path the server answers itself is refused at its row', async ({ page }) => {
  await page.goto('/admin/system?tab=redirects')
  await page.getByRole('button', { name: 'Zeile hinzufügen' }).click()
  const from = page.getByRole('textbox', { name: 'Von' })
  await from.fill('/admin/x')
  await page.getByRole('textbox', { name: 'Nach' }).fill('/team')

  const response = await submitSave(page)
  expect(response.status()).toBe(400)
  const reason = '„Von“ kann auf den reservierten Pfad /admin passen, den der Server selbst beantwortet.'
  const fix = 'Lösung: Einen anderen Pfad eingeben.'
  const error = page.locator('.ui-repeater__row').first().locator('.ui-field__error')
  await expect(error.locator('.ui-message-lines__message')).toHaveText(reason)
  await expect(error.locator('.fix-line')).toHaveText(fix)
  await expect(from).toHaveAccessibleDescription(`${reason} ${fix}`)
  const notice = page.locator('.editor__error')
  await refusedAt(page, `Regeln › Zeile 1 › Von: ${reason}`)
  await expect(notice.locator('.fix-line')).toHaveText(fix)
  await expect(from).toBeFocused()
  await page.getByRole('textbox', { name: 'Nach' }).focus()
  await notice.getByRole('link', { name: 'Regeln › Zeile 1 › Von' }).click()
  await expect(from).toBeFocused()
  await expect(notice).not.toContainText('HTTP 400')
  await expect(page.getByRole('region', { name: 'Benachrichtigungen' }).locator('.ui-toast--error')).toHaveCount(0)
  await expect(page.locator('.editor__error')).not.toContainText('can match the reserved path')
  await expect(from).toHaveValue('/admin/x')
})

test('a redirect source under the build assets path is refused at its row', async ({ page }) => {
  await page.goto('/admin/system?tab=redirects')
  await page.getByRole('button', { name: 'Zeile hinzufügen' }).click()
  const from = page.getByRole('textbox', { name: 'Von' })
  await from.fill('/_nuxt/entry.js')
  await page.getByRole('textbox', { name: 'Nach' }).fill('/team')

  const response = await submitSave(page)
  expect(response.status()).toBe(400)
  await expect(page.locator('.ui-repeater__row .ui-field__error')).toContainText('reservierten Pfad /_nuxt')
})

test('a redirect source that only shares characters with a reserved path is saved', async ({ page }) => {
  await page.goto('/admin/system?tab=redirects')
  await page.getByRole('button', { name: 'Zeile hinzufügen' }).click()
  await page.getByRole('textbox', { name: 'Von' }).fill('/administration')
  await page.getByRole('textbox', { name: 'Nach' }).fill('/team')
  const response = await submitSave(page)
  expect(response.status()).toBe(200)
})

const writes = (url: URL) => url.pathname.startsWith('/api/redirects') && !url.pathname.endsWith('/presence')

async function refuseLastRow(page: Page, body: (row: number) => object): Promise<number> {
  await page.goto('/admin/system?tab=redirects')
  for (const at of [0, 1, 2, 3]) {
    await page.getByRole('button', { name: 'Zeile hinzufügen' }).click()
    await page.getByRole('textbox', { name: 'Von' }).last().fill(`/neu-${at}`)
    await page.getByRole('textbox', { name: 'Nach' }).last().fill('/team')
  }
  const row = await page.locator('.ui-repeater__row').count()
  await page.route(writes, (route) =>
    route.request().method() === 'GET'
      ? route.fallback()
      : route.fulfill({ status: 400, json: { code: 'VALIDATION', retryable: false, ...body(row) } }),
  )
  await page.getByRole('button', { name: 'Alle zuklappen' }).click()
  await page.getByRole('button', { name: 'Speichern', exact: true }).click()
  return row
}

async function refusedAt(page: Page, line: string): Promise<void> {
  await expect(page.locator('.editor__error .ui-message-lines__message')).toHaveText(
    'Nicht gespeichert. Fehlerhaftes Feld:',
  )
  await expect(page.locator('.editor__error').getByRole('listitem')).toContainText(line)
}

async function leadsToTheLastRow(page: Page, place: string): Promise<void> {
  await page.getByRole('button', { name: 'Alle zuklappen' }).click()
  await page.locator('.editor__error').getByRole('link', { name: place }).click()
  await expect(page.getByRole('textbox', { name: 'Von' })).toBeFocused()
  await expect(page.getByRole('textbox', { name: 'Von' })).toHaveValue('/neu-3')
}

test('a rule the schema check refuses is named by row and field and led to', async ({ page }) => {
  const short = 'must NOT have fewer than 1 characters'
  const row = await refuseLastRow(page, (n) => ({
    error: `redirects.rules: /${n - 1}/from ${short}`,
    step: 'validate.check:redirects.rules',
    details: { problems: [{ path: `/${n - 1}/from`, message: short }] },
  }))

  await refusedAt(page, `Regeln › Zeile ${row} › Von: `)
  await leadsToTheLastRow(page, `Regeln › Zeile ${row} › Von`)
})

test('a rule that redirects in a circle says what to do about it at the field and once in the notice', async ({
  page,
}) => {
  const row = await refuseLastRow(page, (n) => ({
    error: `redirects: Row ${n}: "To" /neu-3 redirects in a loop`,
    step: 'redirects.validate',
    details: {
      row: n,
      field: 'to',
      reason: 'redirect-loop',
      path: '/neu-3',
      fields: [{ field: 'rules', path: `/rules/${n - 1}/to`, message: 'redirects in a loop' }],
    },
  }))
  const cause =
    '„Nach“ /neu-3 führt mit diesen Regeln in eine Weiterleitungsschleife oder eine Kette von mehr als 20 Weiterleitungen.'
  const fix = 'Lösung: Auf das endgültige Ziel verweisen.'

  await refusedAt(page, `Regeln › Zeile ${row} › Nach: ${cause}`)
  await expect(page.locator('.editor__error .fix-line')).toHaveText(fix)
  await expect(page.getByRole('textbox', { name: 'Nach' })).toBeFocused()
  const error = page.locator('.ui-repeater__row').last().locator('.ui-field__error')
  await expect(error.locator('.ui-message-lines__message')).toHaveText(cause)
  await expect(error.locator('.fix-line')).toHaveText(fix)
})

test('rules refused as a whole show the whole focus ring of the button that adds one', async ({ page }) => {
  await refuseLastRow(page, () => ({
    error: 'redirects: too complex',
    step: 'redirects.validate',
    details: { reason: 'too-complex', fields: [{ field: 'rules', path: '/rules', message: 'too complex' }] },
  }))
  const add = page.getByRole('button', { name: 'Zeile hinzufügen' })
  await expect(add).toBeFocused()
  await expect(add).toHaveCSS('outline-style', 'solid')
  expect(await ringCut(add)).toBe(0)
})

test('a row the server refuses without words is named and opened', async ({ page }) => {
  const row = await refuseLastRow(page, (n) => ({
    error: `redirects: Row ${n}: from is reserved by the house style`,
    details: { row: n, field: 'from', reason: 'something-new' },
  }))

  await refusedAt(page, `Regeln › Zeile ${row}: Der Server nimmt diese Zeile nicht an.`)
  await leadsToTheLastRow(page, `Regeln › Zeile ${row}`)
})

test('the bin of a rule row is grey and the bin of a table row is red', async ({ page }) => {
  await page.route('**/api/admin/redirects/auto', (route) => route.fulfill({ json: [{ from: '/alt', to: '/neu' }] }))
  await page.goto('/admin/system?tab=redirects')
  const add = page.getByRole('button', { name: 'Zeile hinzufügen' })
  await add.click()
  const colour = (locator: ReturnType<typeof page.locator>) =>
    locator.first().evaluate((element) => getComputedStyle(element).color)
  const token = (name: string) =>
    page
      .locator('.admin')
      .first()
      .evaluate((element, value) => {
        const probe = element.appendChild(document.createElement('span'))
        probe.style.color = `var(${value})`
        const found = getComputedStyle(probe).color
        probe.remove()
        return found
      }, name)
  expect(await colour(page.locator('.ui-sort-row__btn--remove:not(:disabled)'))).toBe(await token('--k-text-secondary'))
  expect(await colour(page.locator('.redirects-auto td button'))).toBe(await token('--k-danger-text'))
})

test('the redirect of a moved page says that a rule keeps it out of the published list, once that rule is saved', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', { locale: 'de', slug: 'anfahrt-alt', title: 'Anfahrt', status: 'published' }),
  )
  await adminApi.write('PATCH', `/pages/${id}`, { locale: 'de', slug: 'anfahrt-neu' })
  await page.goto('/admin/system?tab=redirects')
  const row = page.locator('.redirects-auto tbody tr').filter({ hasText: '/anfahrt-alt' })
  await expect(row).toContainText('/anfahrt-neu')
  await expect(async () => {
    await page.getByRole('button', { name: 'Automatische Weiterleitungen neu laden' }).click()
    await expect(row.locator('.ui-note-line')).toHaveCount(0, { timeout: 1000 })
  }).toPass()

  await page.getByRole('button', { name: 'Zeile hinzufügen' }).click()
  await page.getByRole('textbox', { name: 'Von' }).last().fill('/anfahrt-neu')
  await page.getByRole('textbox', { name: 'Nach' }).last().fill('/team')
  expect((await submitSave(page)).status()).toBe(200)
  await expect(row.locator('.ui-message-lines__message')).toHaveText(
    'Wird nicht veröffentlicht: Die Regel „/anfahrt-neu“ leitet die neue Adresse um. Die alte Adresse antwortet mit „nicht gefunden“.',
  )
  await expect(row.locator('.fix-line')).toHaveText(
    'Lösung: Die Regel so ändern, dass sie /anfahrt-neu nicht umleitet.',
  )

  const target = row.locator('td').nth(1).locator('.path-text')
  const [old, moved] = [await row.locator('td').first().locator('.path-text').boundingBox(), await target.boundingBox()]
  expect(old?.y).toBe(moved?.y)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect
    .poll(async () => {
      const [path, note] = [await target.boundingBox(), await row.locator('.ui-note-line').boundingBox()]
      return path !== null && note !== null && note.x === path.x && note.y >= path.y + path.height
    })
    .toBe(true)
})
