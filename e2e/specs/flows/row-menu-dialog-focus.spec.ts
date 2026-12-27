import { isRecord } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

test("closing a user dialog opened from a row menu returns focus to that row's actions button", async ({ page }) => {
  await page.goto('/admin/system?tab=users')
  const trigger = page.getByRole('button', { name: 'Aktionen für editor' })

  await trigger.click()
  await page.getByRole('menuitem', { name: 'Bearbeiten', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Benutzer bearbeiten' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(trigger).toBeFocused()

  await trigger.click()
  await page.getByRole('menuitem', { name: 'Löschen', exact: true }).click()
  const remove = page.getByRole('dialog')
  await expect(remove).toBeVisible()
  await remove.getByRole('button', { name: 'Abbrechen' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(trigger).toBeFocused()
})

test("closing the second-factor reset after its code returns focus to the row's actions button", async ({ page }) => {
  await page.route('**/api/admin/schema', async (route) => {
    const answer = await route.fetch()
    const body: unknown = await answer.json()
    const schema = isRecord(body) ? body : {}
    const capabilities = isRecord(schema.capabilities) ? schema.capabilities : {}
    await route.fulfill({
      response: answer,
      json: {
        ...schema,
        capabilities: {
          ...capabilities,
          secondFactorUsers: { method: 'GET', path: '/users/second-factor' },
          resetSecondFactor: { method: 'DELETE', path: '/users/:id/second-factor' },
        },
      },
    })
  })
  await page.route('**/api/users/second-factor', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  )
  await page.route('**/api/users/*/second-factor', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, enrollmentCode: 'K7QF-2MXD-9PLA' }),
    }),
  )
  await page.goto('/admin/system?tab=users')
  const trigger = page.getByRole('button', { name: 'Aktionen für editor' })

  await trigger.click()
  await page.getByRole('menuitem', { name: 'Einrichtungscode ausstellen' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Einrichtungscode ausstellen' }).click()
  await dialog.getByRole('button', { name: 'Fertig' }).click()
  await page
    .getByRole('dialog', { name: 'Ohne Code schließen?' })
    .getByRole('button', { name: 'Ohne Code schließen' })
    .click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(trigger).toBeFocused()
})

for (const view of ['tree', 'list']) {
  test(`closing a delete dialog opened from a page row menu in the ${view} view returns focus to that menu`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/admin/pages')
    await page.getByRole('button', { name: view === 'tree' ? 'Baum' : 'Liste', exact: true }).click()
    await expect(page.locator(view === 'tree' ? '.collection-tree' : '.list-table').first()).toBeVisible()
    const trigger = page.getByRole('button', { name: /^Mehr Aktionen für / }).first()
    await expect(trigger).toBeVisible()

    await trigger.click()
    await page.getByRole('menuitem', { name: 'Löschen' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog
      .getByRole('button', { name: /^(Abbrechen|Schließen)$/ })
      .last()
      .click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })
}
