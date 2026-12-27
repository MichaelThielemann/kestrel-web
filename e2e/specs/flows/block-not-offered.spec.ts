import { idOf } from '../../support/api.ts'
import { save, treeBlock } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

test('a block with offered: false is not in the picker, while a page that holds one is still edited and delivered', async ({
  page,
  adminApi,
}) => {
  const slug = `zitat-${String(Date.now())}`
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug,
      title: slug,
      status: 'published',
      body: [{ id: 'q1', type: 'quote', props: { text: 'Erste Fassung' } }],
    }),
  )
  await page.goto(`/admin/pages/${id}?locale=de`)

  await page.getByRole('button', { name: 'Block hinzufügen' }).first().click()
  const picker = page.getByRole('dialog', { name: 'Block wählen' })
  await expect(picker.locator('.block-picker-item__label').first()).toBeVisible()
  await expect(picker.getByText('Zitat', { exact: true })).toHaveCount(0)
  await expect(picker.getByRole('group', { name: 'Nach Tag filtern' }).first()).toBeVisible()
  await expect(picker.getByText('quotes')).toHaveCount(0)
  await picker.getByRole('searchbox').fill('Zitat')
  await expect(picker.getByText('Keine Blöcke gefunden')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(picker).toBeHidden()

  await treeBlock(page, 'Zitat').click()
  await expect(
    page.getByText('Dieser Block steht beim Hinzufügen nicht mehr zur Auswahl. Vorhandene bleiben erhalten.'),
  ).toBeVisible()
  await page.getByLabel('Wortlaut').fill('Zweite Fassung')
  await page.getByRole('button', { name: 'Block duplizieren' }).click()
  await expect(treeBlock(page, 'Zitat')).toHaveCount(2)
  await save(page)

  await expect
    .poll(
      async () => {
        const html = await (await page.request.get(`/${slug}`)).text()
        return html.match(/<blockquote[^>]*>Zweite Fassung<\/blockquote>/g)?.length ?? 0
      },
      { timeout: 30_000 },
    )
    .toBe(2)
})
