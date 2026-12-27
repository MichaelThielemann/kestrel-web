import type { Page } from '@playwright/test'
import { idOf, type Api } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const NAMES = ['Sammel Alpha', 'Sammel Beta', 'Sammel Gamma']
const SLUGS = ['sammel-alpha', 'sammel-beta', 'sammel-gamma']

async function createBatch(api: Api): Promise<string[]> {
  const ids: string[] = []
  for (const [index, title] of NAMES.entries()) {
    ids.push(
      idOf(
        await api.call('POST', '/pages', {
          locale: 'de',
          slug: SLUGS[index],
          title,
          status: 'published',
          body: [{ id: 's1', type: 'prose', props: { body: `<p>${title}</p>` } }],
        }),
      ),
    )
  }
  return ids
}

async function openList(page: Page): Promise<void> {
  await page.goto('/admin/pages?locale=de')
  await page.getByRole('button', { name: 'Liste', exact: true }).click()
  await expect(page.getByRole('row', { name: /Sammel Gamma/ })).toBeVisible()
}

async function select(page: Page, titles: string[]): Promise<void> {
  for (const title of titles) await page.getByRole('checkbox', { name: `${title} auswählen` }).check()
  await expect(page.getByText(`${titles.length} ausgewählt`).first()).toBeVisible()
}

test('a bulk action on selected pages withdraws, publishes and deletes exactly those pages, which visitors see', async ({
  page,
  adminApi,
  visitor,
}) => {
  const ids = await createBatch(adminApi)
  const status = async (slug: string): Promise<number> => (await visitor.get(`/${slug}`)).status()
  try {
    await openList(page)
    await select(page, ['Sammel Alpha', 'Sammel Beta'])
    const withdrawn = page.waitForResponse(
      (response) =>
        response.request().method() === 'PATCH' &&
        response.ok() &&
        new URL(response.url()).pathname === `/api/pages/${ids[1]}`,
    )
    await page.getByRole('button', { name: 'Zurückziehen' }).click()
    const takeBack = page.getByRole('dialog', { name: '2 Einträge zurückziehen?' })
    await expect(takeBack.getByText('2 Einträge sind danach nicht mehr öffentlich erreichbar.')).toBeVisible()
    expect(await status('sammel-alpha')).toBe(200)
    await takeBack.getByRole('button', { name: '2 Einträge zurückziehen' }).click()
    await withdrawn
    await expect.poll(() => status('sammel-alpha')).toBe(404)
    await expect.poll(() => status('sammel-beta')).toBe(404)
    expect(await status('sammel-gamma')).toBe(200)
    await expect(page.getByRole('row', { name: /Sammel Alpha/ })).toContainText('Entwurf')
    await expect(page.getByRole('row', { name: /Sammel Gamma/ })).toContainText('Veröffentlicht')

    await select(page, ['Sammel Alpha', 'Sammel Beta'])
    await page.getByRole('button', { name: 'Veröffentlichen' }).click()
    const confirm = page.getByRole('dialog', { name: '2 Einträge veröffentlichen?' })
    await expect(confirm.getByRole('link', { name: /Sammel Alpha/ })).toBeVisible()
    await expect(confirm.getByRole('link', { name: /Sammel Beta/ })).toBeVisible()
    expect(await status('sammel-alpha')).toBe(404)
    await confirm.getByRole('button', { name: '2 Einträge veröffentlichen' }).click()
    await expect(confirm).toBeHidden()
    await expect.poll(() => status('sammel-alpha')).toBe(200)
    await expect.poll(() => status('sammel-beta')).toBe(200)
    await expect(page.getByRole('row', { name: /Sammel Beta/ })).toContainText('Veröffentlicht')

    await select(page, ['Sammel Alpha', 'Sammel Beta'])
    await page.getByRole('button', { name: 'Löschen', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '2 Einträge löschen?' })
    await expect(
      dialog.getByText(/^Die Einträge kommen mit allen Sprachen und Versionen in den Papierkorb/),
    ).toBeVisible()
    await dialog.getByRole('button', { name: '2 Einträge löschen' }).click()
    await expect(page.getByRole('row', { name: /Sammel Alpha/ })).toHaveCount(0)
    await expect(page.getByRole('row', { name: /Sammel Beta/ })).toHaveCount(0)
    await expect(page.getByRole('row', { name: /Sammel Gamma/ })).toBeVisible()
    await expect.poll(() => status('sammel-alpha')).toBe(404)
    await expect.poll(() => status('sammel-beta')).toBe(404)
    expect(await status('sammel-gamma')).toBe(200)
    expect((await adminApi.raw('GET', `/admin/pages/${ids[0]}?locale=de`)).status).toBe(404)
    expect((await adminApi.raw('GET', `/admin/pages/${ids[2]}?locale=de`)).status).toBe(200)
  } finally {
    for (const id of ids) await adminApi.raw('DELETE', `/pages/${id}`)
  }
})
