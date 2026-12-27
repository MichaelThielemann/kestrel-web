import { idOf } from '../../support/api.ts'
import { treeBlock } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

const body =
  '<div id="__NUXT_DATA__">[1]</div><h2 id="teleports">Abschnitt</h2><h2 id="anker">Anker</h2><p id="__nuxt">Text</p>'

test("rich text naming the page's own element ids keeps only its own anchors, and the page hydrates normally", async ({
  adminApi,
  browser,
  baseURL,
  visitor,
  csp,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'kennungen',
      title: 'Kennungen',
      status: 'published',
      body: [{ id: 'k1', type: 'prose', props: { body } }],
    }),
  )
  const stored = await adminApi.call('GET', `/admin/pages/${id}`)
  expect(JSON.stringify(stored)).not.toContain('__NUXT_DATA__')

  await expect.poll(async () => (await visitor.get('/kennungen')).status()).toBe(200)
  const html = await (await visitor.get('/kennungen')).text()
  expect(html.match(/id="__NUXT_DATA__"/g)).toHaveLength(1)
  expect(html.match(/id="teleports"/g)?.length ?? 0).toBeLessThanOrEqual(1)
  expect(html.match(/id="__nuxt"/g)).toHaveLength(1)
  expect(html).toContain('id="anker"')

  const anonymous = await browser.newContext({ baseURL })
  csp.context(anonymous)
  const visit = await anonymous.newPage()
  const errors: string[] = []
  visit.on('pageerror', (error) => errors.push(error.message))
  visit.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await visit.goto('/kennungen')
  await expect(visit.getByRole('heading', { name: 'Anker' })).toBeVisible()
  const state = await visit.evaluate(() => ({
    payload: Array.from(document.querySelectorAll("[id='__NUXT_DATA__']"), (element) => element.tagName),
    mounted: Reflect.get(document.getElementById('__nuxt') ?? {}, '__vue_app__') !== undefined,
    anchor: document.getElementById('anker')?.tagName ?? null,
  }))
  expect(state).toEqual({ payload: ['SCRIPT'], mounted: true, anchor: 'H2' })
  expect(errors).toEqual([])
  await anonymous.close()
})

test.describe('full screen', () => {
  test.use({ storageState: ADMIN_STATE })

  test('the editor of a block opens full screen and leaves again with its text, undo history and focus intact', async ({
    page,
    adminApi,
  }) => {
    const id = idOf(
      await adminApi.call('POST', '/pages', {
        locale: 'de',
        slug: 'grossansicht',
        title: 'Großansicht',
        status: 'published',
        body: [{ id: 'v1', type: 'prose', props: { body: '<p>Erster Absatz</p>' } }],
      }),
    )
    await page.goto(`/admin/pages/${id}?locale=de`)
    await treeBlock(page, 'Fließtext').click()
    const editor = page.locator('.ProseMirror')
    await editor.click()
    await page.keyboard.press('End')
    await page.keyboard.type(' und mehr')
    const toggle = page.getByRole('button', { name: 'Vollbild' })
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')

    await toggle.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('.ProseMirror')).toBeFocused()
    await expect(dialog.locator('.ProseMirror')).toContainText('Erster Absatz und mehr')
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    const scrollLocked = await page.evaluate(
      () => getComputedStyle(document.body).overflow === 'hidden' || document.body.hasAttribute('data-scroll-locked'),
    )
    expect(scrollLocked).toBe(true)
    await page.keyboard.type('!')
    await expect(dialog.locator('.ProseMirror')).toContainText('Erster Absatz und mehr!')

    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(toggle).toBeFocused()
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('.ProseMirror')).toContainText('Erster Absatz und mehr!')
    const stillLocked = await page.evaluate(
      () => getComputedStyle(document.body).overflow === 'hidden' || document.body.hasAttribute('data-scroll-locked'),
    )
    expect(stillLocked).toBe(false)

    await page.locator('.ProseMirror').click()
    await page.keyboard.press('Control+z')
    await expect(page.locator('.ProseMirror')).not.toContainText('!')
  })

  test('Escape closes an open link panel first and leaves full screen only with the next press', async ({
    page,
    adminApi,
  }) => {
    const id = idOf(
      await adminApi.call('POST', '/pages', {
        locale: 'de',
        slug: 'grossansicht-link',
        title: 'Großansicht Link',
        status: 'published',
        body: [{ id: 'v2', type: 'prose', props: { body: '<p>Text</p>' } }],
      }),
    )
    await page.goto(`/admin/pages/${id}?locale=de`)
    await treeBlock(page, 'Fließtext').click()
    await page.getByRole('button', { name: 'Vollbild' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Link', exact: true }).click()
    const field = dialog.getByRole('textbox', { name: 'Ziel' })
    await expect(field).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(field).toBeHidden()
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })
})
