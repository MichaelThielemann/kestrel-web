import { idOf } from '../../support/api.ts'
import { violations } from '../../support/axe.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

test("names every selectable block of the preview by type and place, in the admin's language", async ({
  page,
  adminApi,
  seed,
}) => {
  const gallery = (id: string) => ({ id, type: 'gallery', props: { images: [seed.photo, seed.spare] } })
  const columns = (id: string, right: unknown[] = []) => ({
    id,
    type: 'columns',
    props: {},
    slots: { left: [], right },
  })
  const body = [gallery('g1'), gallery('g2'), columns('c1'), columns('c2', [gallery('g3')])]
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'en',
      slug: 'block-names',
      title: 'Block names',
      status: 'draft',
      body,
    }),
  )
  try {
    await page.goto(`/admin/pages/${id}?locale=en`)
    const frame = page.frameLocator('.block-preview iframe')
    await expect(frame.locator('.block-marker')).toHaveCount(5)
    await expect(frame.locator('.block-gallery img')).toHaveCount(6)
    expect(await violations(page)).toEqual([])
    for (const name of [
      'Galerie, Position 1',
      'Galerie, Position 2',
      'Spalten, Position 3',
      'Spalten, Position 4',
      'Galerie, Position 1, in Spalten, Position 4, Rechte Spalte',
    ])
      await expect(frame.getByRole('button', { name, exact: true })).toBeVisible()
    await page.locator("[data-block-id='g1'] > .block-tree__row .block-tree__node-label").click()
    await expect(frame.getByRole('button', { name: 'Galerie, Position 1', exact: true, pressed: true })).toBeVisible()
    expect(await violations(page)).toEqual([])
    const second = frame.getByRole('button', { name: 'Galerie, Position 2', exact: true })
    await second.focus()
    await second.press('Enter')
    await expect(frame.getByRole('button', { name: 'Galerie, Position 2', exact: true, pressed: true })).toBeVisible()
    await expect(page.locator("[data-block-id='g2'] > .block-tree__row .block-tree__node-label")).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    const first = frame.getByRole('button', { name: 'Galerie, Position 1', exact: true })
    await first.focus()
    await first.press('Space')
    await expect(frame.getByRole('button', { name: 'Galerie, Position 1', exact: true, pressed: true })).toBeVisible()
    await expect(page.locator("[data-block-id='g1'] > .block-tree__row .block-tree__node-label")).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})
