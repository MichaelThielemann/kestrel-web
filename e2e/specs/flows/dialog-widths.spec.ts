import type { Page } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { submitSave } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { headerAction } from '../../support/header.ts'

test.use({ storageState: ADMIN_STATE })

const MD = 512
const XL = 1280
const LONG =
  'Die Nachbarschaft lädt zum Fest auf der gemeinschaftlichen Dachterrasse ein, mit Musik, Essen und Führungen durch die neuen Beete. '.repeat(
    6,
  )

async function widthOf(page: Page, name: string): Promise<number> {
  const box = await page.getByRole('dialog', { name }).boundingBox()
  if (!box) throw new Error(`${name} is not shown`)
  return Math.round(box.width)
}

async function differencesWidth(page: Page, id: string): Promise<number> {
  await page.goto(`/admin/pages/${id}?locale=de`)
  await headerAction(page, 'Versionen')
  const history = page.getByRole('dialog', { name: 'Versionen' })
  await history.getByRole('listbox', { name: 'Versionen, neueste zuerst' }).getByRole('option').last().click()
  await history.getByRole('button', { name: 'Unterschiede' }).click()
  await expect(page.getByRole('dialog', { name: 'Unterschiede' }).locator('.history-words')).not.toHaveCount(0)
  return widthOf(page, 'Unterschiede')
}

test('a comparison is as wide as what differs, from the width of a question up to a readable line', async ({
  page,
  adminApi,
}) => {
  const short = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'breite-kurz',
      title: 'Fest 2027',
      status: 'draft',
      body: [],
    }),
  )
  const long = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'breite-lang',
      title: 'Fest',
      status: 'draft',
      body: [{ id: 'w1', type: 'prose', props: { body: '<p>Text.</p>' } }],
    }),
  )
  try {
    await adminApi.write('PATCH', `/pages/${short}`, { locale: 'de', title: 'Fest im Frühling' })
    await adminApi.write('PATCH', `/pages/${long}`, {
      locale: 'de',
      body: [{ id: 'w1', type: 'prose', props: { body: `<p>${LONG}</p>` } }],
    })
    expect(await differencesWidth(page, short)).toBe(MD)
    const wide = await differencesWidth(page, long)
    expect(wide).toBeGreaterThan(MD + 200)
    expect(wide).toBeLessThan(900)
  } finally {
    await adminApi.raw('DELETE', `/pages/${short}`)
    await adminApi.raw('DELETE', `/pages/${long}`)
  }
})

test('the sentences of a dialog wrap to its width and never set it', async ({ page, adminApi }) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', { locale: 'de', slug: 'breite-konflikt', title: 'Fest', status: 'draft' }),
  )
  try {
    await page.goto(`/admin/pages/${id}?locale=de`)
    await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('Fest hier')
    await adminApi.write('PATCH', `/pages/${id}`, { locale: 'de', title: 'Fest dort' })
    expect((await submitSave(page)).status()).toBe(409)
    expect(await widthOf(page, 'Inzwischen geändert')).toBe(MD)
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('the block picker keeps its width while the search narrows what it offers, and the viewer of a picture takes the full width', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'breite-auswahl',
      title: 'Auswahl',
      status: 'draft',
      body: [],
    }),
  )
  try {
    await page.goto(`/admin/pages/${id}?locale=de`)
    await page.getByRole('button', { name: 'Block hinzufügen' }).first().click()
    const before = await widthOf(page, 'Block wählen')
    expect(before).toBe(1024)
    await page.getByRole('dialog', { name: 'Block wählen' }).getByRole('searchbox').fill('zzzz')
    expect(await widthOf(page, 'Block wählen')).toBe(before)
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
  await page.goto('/admin/media')
  await page
    .getByRole('button', { name: /\.(png|jpg|webp)/ })
    .first()
    .dblclick()
  const viewer = page.locator('.ui-dialog__content--xl')
  await expect(viewer).toBeVisible()
  expect(Math.round((await viewer.boundingBox())?.width ?? 0)).toBe(Math.min(XL, 1440 - 32))
})

test('a question stays at its width, and the list of sessions has one width', async ({ page }) => {
  await page.goto('/admin/pages')
  await page.getByRole('button', { name: 'Konto' }).click()
  await page.getByRole('menuitem', { name: 'Aktive Sitzungen' }).click()
  await expect(page.getByRole('dialog', { name: 'Aktive Sitzungen' }).locator('.sessions__item').first()).toBeVisible()
  const list = await widthOf(page, 'Aktive Sitzungen')
  expect(list).toBeGreaterThan(MD)
  expect(list).toBeLessThan(900)
  await page.getByRole('button', { name: 'Alle anderen beenden' }).isVisible()
  await page.getByRole('button', { name: 'Abmelden' }).first().click()
  expect(await widthOf(page, 'Von dieser Sitzung abmelden?')).toBe(MD)
})
