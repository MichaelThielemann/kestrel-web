import { join } from 'node:path'
import { Api } from '../../support/api.ts'
import { ADMIN, EXTRA_PORTS, WORK_DIR } from '../../support/env.ts'
import { startExtraServer, type ExtraServer } from '../../support/extra-server.ts'
import { expect, test } from '../../support/fixtures.ts'

const MAIN_LINKS_URL = `http://127.0.0.1:${EXTRA_PORTS.mainLinks}`
const LINKS =
  '<p><a id="plain" href="/a">Plain link</a> <a id="button" role="button" href="/b">Button link</a> <a id="classed" class="btn" href="/c">Classed button</a> <a id="own" class="own" href="/d">Own style</a></p><style>.own { color: rgb(1, 2, 3); text-decoration: none; }</style>'
let server: ExtraServer | undefined

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  server = await startExtraServer(EXTRA_PORTS.mainLinks, join(WORK_DIR, 'main-links'), {
    NUXT_PUBLIC_KESTREL_MAIN_LINKS: 'true',
  })
})

test.afterAll(async () => {
  await server?.stop()
  server = undefined
})

async function styleOf(page: import('@playwright/test').Page, id: string) {
  return page.locator(`#${id}`).evaluate((element) => {
    const style = getComputedStyle(element)
    return { color: style.color, decoration: style.textDecorationLine }
  })
}

test("with NUXT_PUBLIC_KESTREL_MAIN_LINKS the links in the main content take the accent colour and an underline, buttons and a block's own style excepted", async ({
  page,
}) => {
  const admin = await new Api(MAIN_LINKS_URL).login(ADMIN.username, ADMIN.password)
  await admin.call('POST', '/pages', {
    locale: 'de',
    slug: 'verweise',
    title: 'Verweise',
    status: 'published',
    body: [{ id: 'm1', type: 'prose', props: { body: '<p>Text</p>' } }],
  })
  await expect.poll(async () => (await fetch(`${MAIN_LINKS_URL}/verweise`)).status).toBe(200)

  await page.goto(`${MAIN_LINKS_URL}/verweise`)
  await expect(page.locator('main#site-main')).toHaveClass(/site__main--links/)
  await page.locator('main#site-main').evaluate((main, html) => {
    main.insertAdjacentHTML('beforeend', html)
  }, LINKS)
  const plain = await styleOf(page, 'plain')
  expect(plain.decoration).toBe('underline')
  const reset = await page.locator('header .site__title a').evaluate((link) => ({
    color: getComputedStyle(link).color,
    decoration: getComputedStyle(link).textDecorationLine,
  }))
  expect(reset.decoration).toBe('none')
  expect(plain.color).not.toBe(reset.color)
  expect((await styleOf(page, 'button')).decoration).toBe('none')
  expect((await styleOf(page, 'classed')).decoration).toBe('none')
  expect(await styleOf(page, 'own')).toEqual({ color: 'rgb(1, 2, 3)', decoration: 'none' })
})

test('without the option the layer draws no link style in the main content', async ({ page, adminApi, baseURL }) => {
  await adminApi.call('POST', '/pages', {
    locale: 'de',
    slug: 'verweise-aus',
    title: 'Verweise aus',
    status: 'published',
    body: [{ id: 'm2', type: 'prose', props: { body: '<p>Text</p>' } }],
  })
  await expect.poll(async () => (await fetch(`${baseURL}/verweise-aus`)).status).toBe(200)
  await page.goto(`${baseURL}/verweise-aus`)
  await expect(page.locator('main#site-main')).not.toHaveClass(/site__main--links/)
  await page.locator('main#site-main').evaluate((main, html) => {
    main.insertAdjacentHTML('beforeend', html)
  }, LINKS)
  expect((await styleOf(page, 'plain')).decoration).toBe('none')
})
