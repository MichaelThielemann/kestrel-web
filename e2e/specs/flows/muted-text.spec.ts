import type { Locator } from '@playwright/test'
import { idOf, isRecord } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

const look = (text: Locator) =>
  text.evaluate((element) => {
    const probe = document.createElement('span')
    probe.style.color = 'var(--k-text-secondary)'
    element.append(probe)
    const muted = getComputedStyle(probe).color
    probe.remove()
    const style = getComputedStyle(element)
    return { muted: style.color === muted, align: style.textAlign }
  })

test.describe('an empty list says so in the muted colour, in the middle', () => {
  test.use({ storageState: ADMIN_STATE })

  for (const tab of ['modules', 'pipelines']) {
    test(`when the filter of the insights ${tab} matches nothing`, async ({ page }) => {
      await page.goto(`/admin/insights?tab=${tab}`)
      await page.getByRole('textbox', { name: 'Filtern' }).fill('nothing-is-called-this')
      expect(await look(page.locator(`.insights-${tab} .ui-empty__title`))).toEqual({ muted: true, align: 'center' })
    })
  }

  test('when a kind of trigger has none', async ({ page }) => {
    await page.route(
      (url) => url.pathname === '/api/admin/insights/manifest',
      async (route) => {
        const answer = await route.fetch()
        const manifest: unknown = await answer.json()
        await route.fulfill({
          response: answer,
          json: isRecord(manifest) ? { ...manifest, triggers: { http: [], events: [], crons: [] } } : manifest,
        })
      },
    )
    await page.goto('/admin/insights?tab=triggers')
    const titles = page.locator('.insights-triggers .ui-empty__title')
    await expect(titles).toHaveCount(3)
    expect(await look(titles.first())).toEqual({ muted: true, align: 'center' })
  })
})

test.describe('an account that may only read', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('sees that nothing is chosen as a muted dash', async ({ page, adminApi, freshAdminApi }) => {
    await freshAdminApi.call('POST', '/users', {
      username: 'reader-of-chips',
      password: 'reader of chips passphrase',
      roles: ['viewer'],
    })
    const id = idOf(
      await adminApi.call('POST', '/pages', {
        locale: 'de',
        slug: 'ohne-auswahl',
        title: 'Ohne Auswahl',
        status: 'draft',
        body: [{ id: 'g1', type: 'gallery', props: {} }],
      }),
    )
    try {
      await page.goto('/admin/login')
      await page.getByRole('textbox', { name: 'Benutzername' }).fill('reader-of-chips')
      await page.getByLabel('Passwort', { exact: true }).fill('reader of chips passphrase')
      await page.getByRole('button', { name: 'Anmelden' }).click()
      await expect(page).not.toHaveURL(/\/admin\/login/)
      await page.goto(`/admin/pages/${id}?locale=de`)
      await page.locator('[data-block-id="g1"] .block-tree__node-label').first().click()
      expect((await look(page.locator('.ui-value-chips--empty'))).muted).toBe(true)
    } finally {
      await adminApi.raw('DELETE', `/pages/${id}`)
    }
  })
})
