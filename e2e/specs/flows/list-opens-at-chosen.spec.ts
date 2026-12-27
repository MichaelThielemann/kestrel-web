import type { Page } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { gradientPng } from '../../support/png.ts'

test.use({ storageState: ADMIN_STATE })

async function chosenIsInView(page: Page): Promise<void> {
  const list = page.getByRole('listbox')
  await expect(list).toBeVisible()
  await expect
    .poll(() =>
      list.evaluate((el) => {
        const option = el.querySelector('[aria-selected="true"]')
        if (option === null) return 'no chosen option'
        const frame = el.getBoundingClientRect()
        const box = option.getBoundingClientRect()
        return box.top >= frame.top - 1 && box.bottom <= frame.bottom + 1 ? 'in view' : 'cut off'
      }),
    )
    .toBe('in view')
}

test('a long list with wrapping titles opens at its chosen entry, single and multi select, at both widths', async ({
  page,
  adminApi,
}) => {
  const created: string[] = []
  const add = async (slug: string, title: string, body: unknown[] = []): Promise<string> => {
    const id = idOf(await adminApi.call('POST', '/pages', { locale: 'de', slug, title, status: 'draft', body }))
    created.push(id)
    return id
  }
  try {
    const chosen = await add('gewaehlter-eintrag', 'Gewählter Eintrag')
    for (let n = 1; n <= 12; n += 1) {
      await add(
        `langer-titel-${String(n)}`,
        `Projektdokumentation und Baustellentagebuch für den dritten Bauabschnitt einschließlich aller Nachträge und Genehmigungen ${String(n)}`,
      )
    }
    const editor = await add('liste-oeffnet-am-eintrag', 'Liste öffnet am Eintrag', [
      { id: 'f1', type: 'fields', props: { page: chosen, pages: [chosen] } },
    ])
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`/admin/pages/${editor}?locale=de`)
      if (width < 700) await page.getByRole('button', { name: 'Struktur', exact: true }).click()
      await page.locator('.block-tree__node-label').filter({ hasText: 'Alle Feldarten' }).first().click()
      for (const name of [/^Seite(\s|$)/, /^Seiten(\s|$)/]) {
        await page
          .locator('.ui-field')
          .filter({ has: page.locator('.ui-field__label', { hasText: name }) })
          .locator('.ui-combobox__chevron')
          .click()
        await chosenIsInView(page)
        await page.keyboard.press('Escape')
        await expect(page.getByRole('listbox')).toHaveCount(0)
      }
    }
  } finally {
    for (const id of created) await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

const hyphensOf = (page: Page, name: string): Promise<string> =>
  page
    .getByRole('option', { name })
    .locator('.ui-combobox__title')
    .evaluate((title) => getComputedStyle(title).hyphens)

test('record titles in a list are hyphenated, a folder name and a file name are not', async ({ page, adminApi }) => {
  const folder = 'Baustellendokumentationsunterlagen'
  const file = 'Genehmigungsunterlagenverzeichnis.png'
  await adminApi.call('POST', '/media/folders', { path: folder.toLowerCase() })
  const form = new FormData()
  form.append('file', new Blob([new Uint8Array(gradientPng(64, 64))], { type: 'image/png' }), file)
  const media = idOf(await adminApi.call('POST', '/media', undefined, form))
  const chosen = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'silbentrennung',
      title: 'Silbentrennungsseite',
      status: 'draft',
      body: [],
    }),
  )
  const editor = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'silbentrennung-felder',
      title: 'Felder',
      status: 'draft',
      body: [{ id: 'f1', type: 'fields', props: { page: chosen } }],
    }),
  )
  try {
    await page.goto(`/admin/pages/${editor}?locale=de`)
    await page.locator('.block-tree__node-label').filter({ hasText: 'Alle Feldarten' }).first().click()
    await page
      .locator('.ui-field')
      .filter({ has: page.locator('.ui-field__label', { hasText: /^Seite(\s|$)/ }) })
      .locator('.ui-combobox__chevron')
      .click()
    expect(await hyphensOf(page, 'Silbentrennungsseite')).toBe('auto')

    await page.goto('/admin/media')
    await expect(page.getByRole('checkbox', { name: `${file} auswählen` })).toBeAttached()
    await page.keyboard.press('Control+k')
    await page.keyboard.type('Genehmigungsunterlagen')
    expect(await hyphensOf(page, file)).toBe('manual')
    await page.keyboard.press('Escape')

    await page.getByRole('checkbox', { name: `${file} auswählen` }).check({ force: true })
    await page
      .getByRole('button', { name: /verschieben/i })
      .first()
      .click()
    await page
      .getByRole('dialog', { name: /verschieben$/ })
      .getByRole('combobox')
      .click()
    expect(await hyphensOf(page, folder.toLowerCase())).toBe('manual')
  } finally {
    await adminApi.raw('DELETE', `/media/${media}`)
    await adminApi.raw('DELETE', `/media/folders/${folder.toLowerCase()}`)
    for (const id of [editor, chosen]) await adminApi.raw('DELETE', `/pages/${id}`)
  }
})
