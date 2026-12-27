import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Browser, BrowserContext, Page } from '@playwright/test'
import { Api, idOf, isRecord, type ApiAnswer } from '../../support/api.ts'
import { ADMIN, EXTRA_PORTS, WORK_DIR } from '../../support/env.ts'
import { startExtraServer, type ExtraServer } from '../../support/extra-server.ts'
import { cspWatch, expect, test, type CspWatch } from '../../support/fixtures.ts'

const URL = `http://127.0.0.1:${EXTRA_PORTS.presenceLists}`
const DIR = join(WORK_DIR, 'presence-lists')
const OFF_URL = `http://127.0.0.1:${EXTRA_PORTS.presenceListsOff}`
let offServer: ExtraServer | undefined
const SHOTS = process.env.KESTREL_E2E_SHOTS
const PEOPLE = ['Ada Lovelace', 'Grace Hopper', 'Alan Turing'].map((username) => ({
  username,
  password: `${username} passphrase`,
}))
const IDLE_SECONDS = 120
let server: ExtraServer | undefined
let people: Api[] = []
let pageIds: string[] = []
let newsIds: string[] = []
let leftOpen: LeftOpen | undefined

test.use({ baseURL: URL, storageState: { cookies: [], origins: [] } })
test.describe.configure({ mode: 'serial' })

async function seed(url: string): Promise<{ pages: string[]; news: string[] }> {
  const admin = await new Api(url).login(ADMIN.username, ADMIN.password)
  for (const person of PEOPLE) await admin.call('POST', '/users', { ...person, roles: ['admin'] })
  const pages: string[] = []
  for (let i = 0; i < 30; i++) {
    const number = String(i + 1).padStart(2, '0')
    pages.push(
      idOf(
        await admin.call('POST', '/pages', {
          locale: 'de',
          slug: `seite-${number}`,
          title:
            i === 2
              ? 'Eine Seite mit einem sehr langen Titel, der in einer schmalen Ansicht umbrechen oder gekürzt werden muss'
              : `Seite ${number}`,
          status: 'draft',
        }),
      ),
    )
  }
  const news: string[] = []
  for (const [slug, title] of [
    ['eins', 'Erster Beitrag'],
    ['zwei', 'Zweiter Beitrag'],
    ['drei', 'Dritter Beitrag'],
  ])
    news.push(idOf(await admin.call('POST', '/blog', { locale: 'de', slug, title, status: 'draft' })))
  return { pages, news }
}

test.beforeAll(async ({ browser }) => {
  server = await startExtraServer(EXTRA_PORTS.presenceLists, DIR, {
    KESTREL_PLAYGROUND_PRESENCE_LISTS: '1',
    KESTREL_PLAYGROUND_IDLE_TIMEOUT: String(IDLE_SECONDS),
  })
  offServer = await startExtraServer(EXTRA_PORTS.presenceListsOff, `${DIR}-off`)
  ;({ pages: pageIds, news: newsIds } = await seed(URL))
  await seed(OFF_URL)
  people = await Promise.all(PEOPLE.map((person) => new Api(URL).login(person.username, person.password)))
  leftOpen = await leaveOpenForTheLastTest(browser)
})

test.afterAll(async () => {
  clearTimeout(leftOpen?.timer)
  await leftOpen?.context.close()
  leftOpen = undefined
  await server?.stop()
  await offServer?.stop()
  server = undefined
  offServer = undefined
})

async function hold(): Promise<void> {
  const [ada, grace, alan] = people
  if (!ada || !grace || !alan) throw new Error('the accounts are not there')
  await ada.call('POST', `/pages/${pageIds[1] ?? ''}/presence`)
  await ada.call('POST', `/blog/${newsIds[1] ?? ''}/presence`)
  await ada.call('POST', '/redirects/presence')
  for (const person of [ada, grace, alan]) {
    await person.call('POST', `/pages/${pageIds[2] ?? ''}/presence`)
    await person.call('POST', `/blog/${newsIds[2] ?? ''}/presence`)
    await person.call('POST', '/settings/presence')
  }
}

async function release(): Promise<void> {
  for (const person of people) {
    for (const path of [
      `/pages/${pageIds[1] ?? ''}`,
      `/pages/${pageIds[2] ?? ''}`,
      `/blog/${newsIds[1] ?? ''}`,
      `/blog/${newsIds[2] ?? ''}`,
      '/redirects',
      '/settings',
    ])
      await person.call('DELETE', `${path}/presence`)
  }
}

async function signIn(page: Page, url = URL): Promise<void> {
  await page.goto(`${url}/admin`)
  await page.getByRole('textbox', { name: 'Benutzername' }).fill(ADMIN.username)
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.password)
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible()
}

interface LeftOpen {
  context: BrowserContext
  atTheLimit: Promise<{ asked: { status: number; background: string | undefined }[]; after: ApiAnswer }>
  timer: NodeJS.Timeout | undefined
  watch: CspWatch
}

async function leaveOpenForTheLastTest(browser: Browser): Promise<LeftOpen> {
  const context = await browser.newContext({
    baseURL: URL,
    locale: 'de-DE',
    storageState: { cookies: [], origins: [] },
  })
  const watch = cspWatch()
  watch.context(context)
  const page = await context.newPage()
  const asked: { status: number; background: string | undefined }[] = []
  page.on('response', (response) => {
    if (/\/api\/admin\/[^/]+\/presence/.test(response.url()))
      asked.push({ status: response.status(), background: response.request().headers()['x-kestrel-background'] })
  })
  await signIn(page)
  await page.goto('/admin/pages')
  await expect(page.locator('main tbody tr').first()).toBeVisible()
  const cookie = (await context.cookies()).find((entry) => entry.name === '__Host-kestrel_token')
  const session = new Api(URL)
  session.token = cookie?.value ?? null
  expect(session.token).not.toBeNull()
  let timer: NodeJS.Timeout | undefined
  const atTheLimit: LeftOpen['atTheLimit'] = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, (IDLE_SECONDS + 10) * 1000)
  }).then(async () => ({ asked: [...asked], after: await session.raw('GET', '/me') }))
  atTheLimit.catch(() => {})
  return { context, atTheLimit, timer, watch }
}

async function setHidden(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
}

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS === undefined) return
  mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: join(SHOTS, `${name}.png`), scale: 'device' })
}

const THREE = 'Wird gerade von Ada Lovelace, Alan Turing und Grace Hopper bearbeitet'
const ONE = 'Wird gerade von Ada Lovelace bearbeitet'
const MARKED_BY_THREE = /: wird gerade von Ada Lovelace, Alan Turing und Grace Hopper bearbeitet$/
const MARKED_BY_ONE = /: wird gerade von Ada Lovelace bearbeitet$/
const EDITING = /: wird gerade von .+ bearbeitet$/

async function overflow(page: Page): Promise<number> {
  return page.evaluate(() =>
    Math.max(
      0,
      ...Array.from(document.querySelectorAll('main .ui-table'), (table) =>
        table.parentElement ? table.parentElement.scrollWidth - table.parentElement.clientWidth : 0,
      ),
    ),
  )
}

async function tooltipOutside(page: Page): Promise<number> {
  const box = await page.locator('.ui-tooltip').first().boundingBox()
  const width = page.viewportSize()?.width ?? 0
  return box ? Math.ceil(Math.max(0, -box.x, box.x + box.width - width)) : Number.NaN
}

async function covered(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const hits: string[] = []
    for (const icon of document.querySelectorAll<SVGElement>('main .presence-mark svg')) {
      const own = icon.getBoundingClientRect()
      if (own.width === 0) continue
      const row = icon.closest('tr, li')
      if (!row) continue
      const boxes: [string, DOMRect][] = []
      for (const element of row.querySelectorAll('svg, input, .ui-badge, .ui-button:not(.presence-mark__button)')) {
        if (!element.closest('.presence-mark')) boxes.push([element.tagName, element.getBoundingClientRect()])
      }
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement
        if (
          !parent ||
          !node.textContent?.trim() ||
          getComputedStyle(parent).visibility === 'hidden' ||
          parent.closest('.ui-table__vh, .collection-tree__vh')
        )
          continue
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const rect of range.getClientRects()) boxes.push([node.textContent.trim(), rect])
      }
      for (const [what, box] of boxes) {
        if (
          box.width > 0 &&
          own.left < box.right - 0.5 &&
          own.right > box.left + 0.5 &&
          own.top < box.bottom - 0.5 &&
          own.bottom > box.top + 0.5
        )
          hits.push(what)
      }
      if (own.right > document.documentElement.clientWidth || own.left < 0) hits.push('viewport')
    }
    return hits
  })
}

type View = 'tree' | 'list' | 'overview'

async function geometry(page: Page, view: View): Promise<number[][]> {
  const rows = view === 'overview' ? page.locator('main .ui-stat') : page.locator('main tbody tr')
  await expect(rows.first()).toBeVisible()
  await page
    .locator('main .list-table__col--updatedAt:is(td), main .list-table__sub-updatedAt')
    .evaluateAll((dates) => {
      for (const date of dates) date.textContent = '01.01.2026, 00:00:00'
    })
  return rows.evaluateAll((elements) =>
    elements.slice(0, 6).map((row) => {
      const parts = row.querySelectorAll(
        'td, .ui-stat__body > *, td .record-name, td .ui-button:not(.presence-mark__button)',
      )
      return [row, ...parts].flatMap((element) => {
        const box = element.getBoundingClientRect()
        return [box.left, box.top, box.width, box.height].map(Math.round)
      })
    }),
  )
}

const VIEWS = [
  ['overview', '/admin'],
  ['list', '/admin/blog'],
  ['tree', '/admin/pages'],
] as const

async function geometries(page: Page, url: string): Promise<Record<string, number[][]>> {
  const found: Record<string, number[][]> = {}
  for (const [view, path] of VIEWS) {
    await page.goto(`${url}${path}`)
    if (view === 'overview') await expect(page.locator('main .ui-stat__value, main .ui-stat').first()).toBeVisible()
    await page.waitForLoadState('networkidle')
    found[view] = await geometry(page, view)
  }
  return found
}

for (const view of [
  { theme: 'light', width: 1440 },
  { theme: 'dark', width: 1440 },
  { theme: 'light', width: 390 },
  { theme: 'dark', width: 390 },
  { theme: 'light', width: 320 },
] as const) {
  test.describe(`${view.theme} at ${String(view.width)}`, () => {
    test.use({
      colorScheme: view.theme,
      viewport: { width: view.width, height: view.width === 1440 ? 900 : 844 },
      deviceScaleFactor: 2,
    })
    const suffix = `${view.theme}-${String(view.width)}`

    test('marks the tree, the list and the overview without moving anything', async ({ page, context }) => {
      await signIn(page, OFF_URL)
      const off = await geometries(page, OFF_URL)
      await expect(page.locator('.presence-mark')).toHaveCount(0)
      await page.goto(`${OFF_URL}/admin/system?tab=settings`)
      await expect(page.getByRole('definition').filter({ hasText: 'wird nicht angezeigt' })).toBeVisible()
      await expect(page.locator('#system-panel-settings input').first()).toBeVisible()
      await shot(page, `system-${suffix}-off`)
      await page.goto('about:blank')
      await context.clearCookies()

      await release()
      await signIn(page)
      expect(await geometries(page, URL)).toEqual(off)
      for (const [name, path] of VIEWS) {
        await page.goto(path)
        await expect(page.locator('main tbody tr, main .ui-stat').first()).toBeVisible()
        await page.waitForLoadState('networkidle')
        await expect(page.locator('.presence-mark')).toHaveCount(0)
        await shot(page, `${name}-${suffix}-nobody`)
      }

      await hold()
      await page.goto('/admin/pages')
      await expect(page.getByRole('button', { name: MARKED_BY_THREE })).toBeAttached()
      await expect(page.getByRole('button', { name: MARKED_BY_ONE })).toBeAttached()
      expect(await geometries(page, URL)).toEqual(off)

      for (const [name, path] of VIEWS) {
        await page.goto(path)
        const marked = page.getByRole('button', { name: MARKED_BY_THREE }).first()
        await expect(marked).toBeAttached()
        await expect(page.getByRole('button', { name: MARKED_BY_ONE }).first()).toBeAttached()
        await page.waitForLoadState('networkidle')
        await shot(page, `${name}-${suffix}-names`)
        if (name === 'list') expect(await overflow(page)).toBe(0)
        expect(await covered(page)).toEqual([])
        await marked.focus()
        await expect(page.getByRole('tooltip')).toContainText(THREE)
        await shot(page, `${name}-${suffix}-focus`)
        expect(await tooltipOutside(page)).toBe(0)
        const address = page.url()
        await marked.click()
        await marked.click()
        await page.keyboard.press('Enter')
        await expect(page.getByRole('tooltip')).toContainText(THREE)
        expect(page.url()).toBe(address)

        await setHidden(page, true)
        await expect(page.getByRole('button', { name: EDITING })).toHaveCount(0)
        const target = await page.evaluate(() => [
          document.activeElement?.tagName,
          document.activeElement?.closest('tr, li') !== null,
        ])
        expect(target).toEqual(['A', true])
        await setHidden(page, false)
        await expect(marked).toBeAttached()
      }

      await page.goto('/admin')
      const card = page.locator('main .ui-stat:has(.presence-mark)').first()
      await expect(card).toBeVisible()
      const box = await card.boundingBox()
      if (!box) throw new Error('the card has no box')
      await page.mouse.click(box.x + box.width - 8, box.y + box.height - 8)
      await expect(page).not.toHaveURL(/\/admin\/?$/)

      await page.goto('/admin/system?tab=settings')
      await expect(page.getByRole('definition').filter({ hasText: 'wird angezeigt' })).toBeVisible()
      await expect(page.locator('.system__presence-hint')).toHaveText('Einstellbar in der Konfiguration der Website.')
      await expect(page.locator('.system__loading')).toHaveCount(0)
      await expect(page.locator('#system-panel-settings input').first()).toBeVisible()
      await shot(page, `system-${suffix}-on`)
    })
  })
}

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

  test('a second tap leaves the names open', async ({ page }) => {
    await signIn(page)
    await hold()
    await page.goto('/admin/blog')
    const marked = page.getByRole('button', { name: MARKED_BY_THREE })
    await marked.tap()
    await expect(page.getByRole('tooltip')).toContainText(THREE)
    await marked.tap()
    await page.waitForTimeout(500)
    await expect(page.getByRole('tooltip')).toContainText(THREE)
    await expect(
      page.getByRole('button', { name: `Zweiter Beitrag: ${ONE.charAt(0).toLowerCase()}${ONE.slice(1)}` }),
    ).toBeVisible()
  })
})

async function unreachable(page: Page): Promise<string[]> {
  const marks = page.locator('main .presence-mark__button:visible')
  const misses: string[] = []
  for (let i = 0; i < (await marks.count()); i++) {
    const mark = marks.nth(i)
    await mark.scrollIntoViewIfNeeded()
    misses.push(
      ...(await mark.evaluate((button) => {
        const box = button.getBoundingClientRect()
        const points = [
          [box.left + 2, box.top + 2],
          [box.right - 2, box.top + 2],
          [box.left + 2, box.bottom - 2],
          [box.right - 2, box.bottom - 2],
          [box.left + box.width / 2, box.top + box.height / 2],
        ] as const
        const hit = points.filter(([x, y]) => button.contains(document.elementFromPoint(x, y))).length
        return box.width >= 24 && box.height >= 24 && hit === points.length
          ? []
          : [`${button.getAttribute('aria-label') ?? ''} ${String(hit)}/5`]
      })),
    )
  }
  return misses
}

async function awayFromEnd(page: Page): Promise<string[]> {
  return page.locator('main tbody tr:has(.presence-mark__button:visible)').evaluateAll((rows) =>
    rows.flatMap((row) => {
      const sub = row.querySelector('.list-table__sub, .collection-tree__sub')
      const last = Array.from(sub?.children ?? [])
        .filter((element) => !element.matches('.presence-mark'))
        .at(-1)
        ?.getClientRects()
      const end = last?.[last.length - 1]
      const icon = Array.from(row.querySelectorAll('.presence-mark svg'), (element) =>
        element.getBoundingClientRect(),
      ).find((box) => box.width > 0)
      const follows =
        end &&
        icon &&
        icon.left >= end.right - 0.5 &&
        icon.left - end.right <= 8 &&
        Math.abs((icon.top + icon.bottom) / 2 - (end.top + end.bottom) / 2) <= 4
      return follows ? [] : [row.querySelector('a[href], td:nth-child(2)')?.textContent ?? 'row']
    }),
  )
}

async function takenFromActions(page: Page): Promise<string[]> {
  const buttons = page.locator(
    'main tbody tr:has(.presence-mark__button:visible) .ui-button:not(.presence-mark__button):visible',
  )
  const taken: string[] = []
  for (let i = 0; i < (await buttons.count()); i++) {
    const button = buttons.nth(i)
    await button.scrollIntoViewIfNeeded()
    taken.push(
      ...(await button.evaluate((element) => {
        const box = element.getBoundingClientRect()
        const points = [
          [box.left + 0.5, box.top + box.height / 2],
          [box.left + 0.5, box.bottom - 6],
          [box.left + 6, box.bottom - 0.5],
          [box.left + box.width / 2, box.top + box.height / 2],
        ] as const
        return points.every(([x, y]) => !document.elementFromPoint(x, y)?.closest('.presence-mark'))
          ? []
          : [element.getAttribute('aria-label') ?? element.tagName]
      })),
    )
  }
  return taken
}

async function rowHeights(page: Page): Promise<number[]> {
  await page.locator('main .list-table__sub-updatedAt').evaluateAll((dates) => {
    for (const date of dates) date.textContent = '01.01.2026, 00:00:00'
  })
  return page
    .locator('main tbody tr')
    .evaluateAll((rows) => rows.map((row) => Math.round(row.getBoundingClientRect().height)))
}

async function reserved(page: Page): Promise<string[]> {
  return page
    .locator(
      'main .list-table__sub, main .list-table__sub > *, main .collection-tree__sub, main td.list-table__col--title > *',
    )
    .evaluateAll((elements: Element[]) =>
      elements
        .filter((element) => getComputedStyle(element).paddingInlineEnd !== '0px' && !element.matches('.ui-badge'))
        .map((element) => element.getAttribute('class') ?? element.tagName),
    )
}

async function indented(page: Page): Promise<number[]> {
  return page.locator('main .collection-tree__sub').evaluateAll((lines) =>
    lines.flatMap((line) => {
      const address = line.firstElementChild?.getBoundingClientRect()
      const badge = line.querySelector('.ui-badge')?.getBoundingClientRect()
      if (!address || !badge || badge.top < address.bottom - 2) return []
      return Math.abs(badge.left - address.left) <= 1 ? [] : [Math.round(badge.left - address.left)]
    }),
  )
}

async function addresses(url: string): Promise<string[]> {
  const admin = await new Api(url).login(ADMIN.username, ADMIN.password)
  const made: string[] = []
  for (let length = 10; length <= 29; length++) {
    const slug = `adresse-${String(length)}-abcdefghijklmnopqrstuvwxyz`.slice(0, length - 1)
    for (const collection of ['blog', 'pages']) {
      made.push(
        `/${collection}/${idOf(await admin.call('POST', `/${collection}`, { locale: 'de', slug: (collection === 'blog' ? slug : `s-${slug}`.slice(0, length - 1)).replace(/-$/, 'x'), title: `Länge ${String(length)}`, status: 'draft' }))}`,
      )
    }
  }
  return made
}

const PHONES = [320, 390, 420] as const
const PHONE_LISTS = ['/admin/blog', '/admin/pages'] as const

test("on phones no row is taller for the sign, which ends the lines under the title and leaves the row's actions free", async ({
  page,
  context,
}) => {
  test.setTimeout(120_000)
  const ada = people[0]
  if (!ada) throw new Error('the accounts are not there')
  await addresses(OFF_URL)
  const made = await addresses(URL)
  await signIn(page, OFF_URL)
  const without = new Map<string, number[]>()
  for (const width of PHONES) {
    await page.setViewportSize({ width, height: 844 })
    for (const path of PHONE_LISTS) {
      await page.goto(`${OFF_URL}${path}`)
      await expect(page.locator('main tbody tr').first()).toBeVisible()
      await page.waitForLoadState('networkidle')
      without.set(`${path} ${String(width)}`, await rowHeights(page))
      expect(await reserved(page), `${path} without signs at ${String(width)}`).toEqual([])
    }
  }
  await page.goto('about:blank')
  await context.clearCookies()

  for (const path of made) await ada.call('POST', `${path}/presence`)
  await signIn(page)
  for (const width of PHONES) {
    await page.setViewportSize({ width, height: 844 })
    for (const path of PHONE_LISTS) {
      const at = `${path} at ${String(width)}`
      await page.goto(path)
      await expect(
        page.getByRole('button', { name: 'Länge 29: wird gerade von Ada Lovelace bearbeitet' }),
      ).toBeAttached()
      await page.waitForLoadState('networkidle')
      await shot(page, `${path.endsWith('blog') ? 'list' : 'tree'}-light-${String(width)}-addresses`)
      expect(await rowHeights(page), at).toEqual(without.get(`${path} ${String(width)}`))
      expect(await unreachable(page), at).toEqual([])
      expect(await awayFromEnd(page), at).toEqual([])
      expect(await takenFromActions(page), at).toEqual([])
      expect(await covered(page), at).toEqual([])
      if (path === '/admin/pages') expect(await indented(page), `wrapped status at ${String(width)}`).toEqual([])
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ colorScheme: 'dark' })
  for (const path of PHONE_LISTS) {
    await page.goto(path)
    await expect(page.getByRole('button', { name: 'Länge 29: wird gerade von Ada Lovelace bearbeitet' })).toBeAttached()
    await shot(page, `${path.endsWith('blog') ? 'list' : 'tree'}-dark-390-addresses`)
  }
  for (const path of made) await ada.call('DELETE', `${path}/presence`)
})

test('the settings tab names the sign below its form', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page)
  await page.goto('/admin/system?tab=settings')
  const row = page.locator('.system__presence-lists')
  await expect(page.locator('#system-panel-settings input').first()).toBeVisible()
  await expect(page.locator('.system__loading')).toHaveCount(0)
  await page.waitForLoadState('networkidle')
  const above = await row.evaluate((element) =>
    Array.from(element.parentElement?.querySelectorAll('input, select, button') ?? [])
      .filter(
        (field) =>
          field.getBoundingClientRect().height > 0 &&
          field.getBoundingClientRect().bottom > element.getBoundingClientRect().top,
      )
      .map((field) => field.outerHTML.slice(0, 160)),
  )
  expect(above).toEqual([])
  const inner = await row.evaluate((element) => {
    const style = getComputedStyle(element)
    return element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  })
  const hint = await row.locator('.system__presence-hint').boundingBox()
  expect(Math.abs((hint?.width ?? 0) - inner)).toBeLessThanOrEqual(1)
  await row.scrollIntoViewIfNeeded()
  await shot(page, 'system-light-390-below')
  await page.setViewportSize({ width: 1440, height: 900 })
  await row.scrollIntoViewIfNeeded()
  await shot(page, 'system-light-1440-below')
})

test('the tooltip has an edge in forced colors', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  await signIn(page)
  await hold()
  await page.goto('/admin/blog')
  await page.getByRole('button', { name: MARKED_BY_THREE }).focus()
  const tooltip = page.locator('.ui-tooltip').first()
  await expect(tooltip).toContainText(THREE)
  expect(
    await tooltip.evaluate((element) => [
      getComputedStyle(element).borderTopStyle,
      getComputedStyle(element).borderTopWidth,
    ]),
  ).toEqual(['solid', '1px'])
  await shot(page, 'tooltip-forced-colors-1440')
})

test('the list view of pages marks its rows', async ({ page }) => {
  await signIn(page)
  await hold()
  await page.goto('/admin/pages')
  await page
    .getByRole('button', { name: 'Liste', exact: true })
    .or(page.getByRole('radio', { name: 'Liste', exact: true }))
    .click()
  await expect(page.locator('main tbody input[type=checkbox]').first()).toBeAttached()
  await page.getByRole('searchbox').first().fill('sehr langen')
  await expect(page.locator('main tbody tr')).toHaveCount(1)
  await expect(page.getByRole('button', { name: MARKED_BY_THREE })).toBeAttached()
  expect(await covered(page)).toEqual([])
  await shot(page, 'list-pages-light-1440-names')
})

test('a list left open keeps asking in the background and the session still ends after the idle limit', async () => {
  test.setTimeout((IDLE_SECONDS + 60) * 1000)
  if (leftOpen === undefined) throw new Error('no list was left open')
  const { asked, after } = await leftOpen.atTheLimit
  expect(asked.length).toBeGreaterThanOrEqual(3)
  expect(asked.every((answer) => answer.background !== undefined)).toBe(true)
  expect(after.status).toBe(401)
  expect(isRecord(after.body)).toBe(true)
  expect(leftOpen.watch.violations, 'Content Security Policy violations').toEqual([])
})
