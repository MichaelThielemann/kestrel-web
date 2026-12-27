import type { Page } from '@playwright/test'
import { idOf, type Api } from '../../support/api.ts'
import { violations } from '../../support/axe.ts'
import { expect, test } from '../../support/fixtures.ts'
import { exportedPage, siteFile } from '../../support/site-export.ts'

const EXPORT_DEADLINE_MS = 30_000
const NAMES = ['Anna', 'Bela', 'Cleo', 'Dora', 'Emil', 'Finn', 'Gina', 'Zoe']
const TERM = 'Hafenlotsin'
const SEARCH_BLOCK = { id: 's1', type: 'search', props: {} }

async function createPage(api: Api, slug: string, title: string, body: unknown[]): Promise<string> {
  return idOf(await api.call('POST', '/pages', { locale: 'de', slug, title, status: 'published', body }))
}

async function search(page: Page, term: string): Promise<void> {
  await page.getByRole('searchbox', { name: 'Website durchsuchen' }).pressSequentially(term)
}

const count = (page: Page) => page.locator('.block-search__count')

test('an entry without a page is found by the site search, which leads to it beyond the entries the page starts with', async ({
  adminApi,
  page,
}) => {
  const sent: string[] = []
  page.on('request', (request) => sent.push(`${decodeURIComponent(request.url())} ${request.postData() ?? ''}`))
  const people: string[] = []
  const pages: string[] = []
  try {
    for (const name of NAMES)
      people.push(
        idOf(
          await adminApi.call('POST', '/team', {
            locale: 'de',
            name: `${name} Beispiel`,
            role: name === 'Zoe' ? TERM : 'Planung',
            status: 'published',
          }),
        ),
      )
    pages.push(await createPage(adminApi, 'suche', 'Suche', [SEARCH_BLOCK]))
    pages.push(
      await createPage(adminApi, 'mannschaft', 'Mannschaft', [
        { id: 't1', type: 'team-list', props: { heading: 'Alle' } },
      ]),
    )
    pages.push(
      await createPage(adminApi, 'team', 'Team', [
        SEARCH_BLOCK,
        { id: 't2', type: 'team-list', props: { heading: 'Wir' } },
      ]),
    )
    const last = `team-${people.at(-1)}`
    await expect.poll(() => siteFile('_data/team/de.json'), { timeout: EXPORT_DEADLINE_MS }).toContain(TERM)
    await expect.poll(() => siteFile('_search/de.json'), { timeout: EXPORT_DEADLINE_MS }).toContain(`"${people[0]}"`)
    await expect.poll(() => exportedPage('/suche'), { timeout: EXPORT_DEADLINE_MS }).toContain('block-search')
    expect(exportedPage('/team')).toContain('Anna Beispiel')
    expect(exportedPage('/team')).not.toContain(TERM)

    await page.goto('/suche')
    await search(page, TERM)
    await expect(count(page)).toHaveText(`1 Treffer für „${TERM}“`)
    expect(await violations(page)).toEqual([])
    await page.getByRole('link', { name: 'Zoe Beispiel' }).click()
    await expect(page).toHaveURL(new RegExp(`/team#${last}$`))
    await expect(page.locator(`#${last}`)).toBeFocused()
    await expect(page.locator(`#${last}`)).toBeInViewport()

    await page.goto('/team')
    await expect(page.locator(`#${last}`)).toHaveCount(0)
    await search(page, TERM)
    await page.getByRole('link', { name: 'Zoe Beispiel' }).click()
    await expect(page.locator(`#${last}`)).toBeFocused()
    await expect(page.locator(`#${last}`)).toBeInViewport()

    const own = page.getByRole('searchbox', { name: 'Name, Aufgabe oder Text' })
    await own.fill('Anna')
    await expect(page.locator('.block-team li')).toHaveCount(1)
    await page.getByRole('link', { name: 'Zoe Beispiel' }).click()
    await expect(page.locator(`#${last}`)).toBeFocused()
    await expect(own).toHaveValue('')

    await page.goto('about:blank')
    await page.route('**/_data/**', (route) => route.fulfill({ status: 404, body: '' }))
    await page.goto('/team')
    await expect(page.locator('.block-team').getByRole('status')).toHaveText(`${NAMES.length} Personen`)
    await page.getByRole('button', { name: 'Weitere anzeigen' }).click()
    await expect(page.getByRole('alert')).toHaveText('Die Liste konnte nicht vollständig geladen werden.')
    const again = page.getByRole('button', { name: 'Erneut versuchen' })
    await expect(again).toBeFocused()
    expect(await violations(page)).toEqual([])
    await page.unroute('**/_data/**')
    await again.click()
    await expect(page.locator('.block-team li').nth(6)).toBeFocused()
    await expect(page.locator('.block-team li')).toHaveCount(NAMES.length)

    await page.goto('about:blank')
    await page.goto(`/team#${last}`)
    await expect(page.locator(`#${last}`)).toBeFocused()
    await expect(page.locator(`#${last}`)).toBeInViewport()
    expect(sent.filter((request) => request.includes(TERM))).toEqual([])

    await page.goto('/suche')
    await page.route('**/_data/**', (route) => route.fulfill({ status: 404, body: '' }))
    await search(page, 'Anna')
    await expect(count(page)).toContainText('Ein Teil der Ergebnisse fehlt.')
    await page.unroute('**/_data/**')
    await page.getByRole('button', { name: 'Erneut versuchen' }).click()
    await expect(page.getByRole('searchbox', { name: 'Website durchsuchen' })).toBeFocused()
    await expect(page.getByRole('link', { name: 'Anna Beispiel' })).toBeVisible()
    await expect(count(page)).not.toContainText('Ein Teil der Ergebnisse fehlt.')
    await expect(page.locator('.block-search').getByRole('link', { name: 'Team', exact: true })).toHaveCount(0)
  } finally {
    for (const id of pages) await adminApi.raw('DELETE', `/pages/${id}`)
    for (const id of people) await adminApi.raw('DELETE', `/team/${id}`)
  }
})
