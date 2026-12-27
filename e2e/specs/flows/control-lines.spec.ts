import type { Page } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { controlLines, type LineException } from '../../support/control-lines.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { gradientPng } from '../../support/png.ts'
import { quiet } from '../../support/quiet.ts'
import { declareSingles, SINGLES } from '../../support/singles.ts'
import type { Seed } from '../../support/seed.ts'
import { purgeTrashed } from '../../support/trash.ts'

test.use({ storageState: ADMIN_STATE })

const EXCEPTIONS: LineException[] = [
  {
    element: '.admin-account__trigger',
    height: 28,
    reason: 'every board, header: the initials are a circle beside the 30 px bell',
  },
  {
    element: '.ui-field-help',
    height: 24,
    reason: 'components board, field label: the help button has the smallest target',
  },
  {
    element: '.editor-status',
    height: 24,
    reason: 'page editor board, header: the button for the status details beside the actions',
  },
  {
    element: '.block-preview-bar .ui-button--icon-sm',
    height: 26,
    reason: 'page editor board, preview bar: icon buttons beside the size switch',
  },
  {
    element: '.insights-graph-toolbar .ui-button--icon-sm',
    height: 26,
    reason: 'module graph board, toolbar: icon buttons beside the zoom field',
  },
  { element: '.block-tree__toggle', height: 24, reason: 'the toggle of a tree row has the smallest target of the kit' },
  {
    element: '.ui-tabs, .ui-tabs__more',
    height: 43,
    reason: 'insights and system boards, header: tabs are as high as the header',
  },
  {
    element: '.ui-repeater__toggle',
    height: 28,
    reason: 'page editor board, repeater: the row itself is the toggle and holds icon buttons of 26 px',
  },
]

interface View {
  name: string
  url: string
  act?: (page: Page) => Promise<void>
  widths?: readonly number[]
}

const WIDTHS = [1440, 1050, 390]
const SHEET = '[role="dialog"]:visible, [role="alertdialog"]:visible'

async function showOnPhone(page: Page, pane: 'Struktur' | 'Bearbeiten'): Promise<void> {
  if ((page.viewportSize()?.width ?? 0) < 700) await page.getByRole('button', { name: pane, exact: true }).click()
}

async function editBlock(page: Page, label: string, index = 0): Promise<void> {
  await showOnPhone(page, 'Struktur')
  await page.locator('.block-tree__node-label').filter({ hasText: label }).nth(index).click()
}

async function headerMenu(page: Page, item: string): Promise<void> {
  const direct = page.locator('.record-actions').getByRole('button', { name: item, exact: true })
  if (await direct.first().isVisible()) return direct.first().click()
  await page.locator('.record-actions__more:visible, .record-actions__menu-phone button:visible').first().click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}

const choose =
  (name: string) =>
  (page: Page): Promise<void> =>
    page
      .getByRole('radio', { name, exact: true })
      .or(page.getByRole('button', { name, exact: true }))
      .first()
      .click()
const check =
  (name: string) =>
  (page: Page): Promise<void> =>
    page.getByRole('checkbox', { name }).check({ force: true })

function viewsOf(seed: Seed, page: string): View[] {
  const editor = `/admin/pages/${page}?locale=de`
  const tab = (area: 'system' | 'insights', ...names: string[]): View[] =>
    names.map((name) => ({ name: `${area} ${name}`, url: `/admin/${area}?tab=${name}` }))
  return [
    { name: 'dashboard', url: '/admin' },
    { name: 'account menu', url: '/admin', act: (p) => p.locator('.admin-account__trigger:visible').click() },
    { name: 'notifications', url: '/admin', act: openMessages },
    { name: 'search', url: '/admin', act: (p) => p.keyboard.press('Control+k') },
    { name: 'page tree', url: '/admin/pages?locale=de', act: choose('Baum') },
    {
      name: 'page list',
      url: '/admin/pages?locale=de',
      act: async (p) => {
        await choose('Liste')(p)
        await p.getByRole('checkbox').nth(1).check({ force: true })
      },
    },
    {
      name: 'page trash',
      url: '/admin/pages?trash=1&locale=de',
      act: (p) => p.getByRole('checkbox').nth(1).check({ force: true }),
    },
    {
      name: 'blog list',
      url: '/admin/blog?locale=de',
      act: (p) => p.getByRole('checkbox').nth(1).check({ force: true }),
    },
    { name: 'new page', url: '/admin/pages/new?locale=de' },
    { name: 'new person', url: '/admin/team/new?locale=de' },
    { name: 'single with blocks', url: `/admin/${SINGLES.blocks}` },
    { name: 'single without blocks', url: `/admin/${SINGLES.flat}` },
    { name: 'published page', url: `/admin/pages/${seed.about}?locale=de` },
    { name: 'versions', url: `/admin/pages/${seed.about}?locale=de`, act: (p) => headerMenu(p, 'Versionen') },
    { name: 'hero', url: editor, act: (p) => editBlock(p, 'Hero') },
    { name: 'event', url: editor, act: (p) => editBlock(p, 'Termin') },
    {
      name: 'every field, filled',
      url: editor,
      act: async (p) => {
        await editBlock(p, 'Alle Feldarten')
        for (const open of await p.getByRole('button', { name: 'Alle ausklappen' }).all()) await open.click()
      },
    },
    { name: 'every field, empty', url: editor, act: (p) => editBlock(p, 'Alle Feldarten', 1) },
    {
      name: 'rich text link',
      url: editor,
      act: async (p) => {
        await editBlock(p, 'Fließtext')
        await p.locator('.ProseMirror').first().click()
        await p.keyboard.press('Control+a')
        await p.locator('.ui-rt-toolbar').getByRole('button', { name: 'Link', exact: true }).first().click()
      },
    },
    {
      name: 'rich text in full screen',
      url: editor,
      act: async (p) => {
        await editBlock(p, 'Fließtext')
        await p.getByRole('button', { name: 'Vollbild', exact: true }).first().click()
        await expect(p.locator(SHEET).locator('.ui-save-button')).toBeVisible()
      },
    },
    {
      name: 'open select',
      url: editor,
      act: async (p) => {
        await showOnPhone(p, 'Bearbeiten')
        await p
          .getByRole('combobox', { name: /^Status/ })
          .first()
          .click()
        await expect(p.getByRole('option', { selected: true })).toBeVisible()
      },
    },
    {
      name: 'open list of times',
      url: editor,
      act: async (p) => {
        await editBlock(p, 'Termin')
        await p.getByRole('button', { name: 'Zeiten anzeigen' }).filter({ visible: true }).nth(1).click()
        await expect(p.getByRole('option', { selected: true })).toBeVisible()
      },
    },
    {
      name: 'free preview width',
      url: editor,
      widths: [1440],
      act: (p) =>
        p
          .getByRole('button', { name: /^Breite einstellen/ })
          .first()
          .click(),
    },
    {
      name: 'media picker',
      url: editor,
      act: async (p) => {
        await editBlock(p, 'Alle Feldarten', 1)
        await p.getByRole('button', { name: 'Mediathek, Bild', exact: true }).click()
        await expect(p.locator(SHEET).locator('img').first()).toBeVisible()
      },
    },
    { name: 'media', url: '/admin/media' },
    { name: 'media table', url: '/admin/media', act: choose('Tabelle') },
    { name: 'media details', url: '/admin/media', act: check('landscape.png auswählen') },
    {
      name: 'media crop',
      url: '/admin/media',
      act: async (p) => {
        await p
          .getByRole('button', { name: /^landscape\.png/ })
          .first()
          .dblclick()
        await p
          .locator(SHEET)
          .getByRole('button', { name: /Zuschneiden/ })
          .first()
          .click()
        await expect(p.locator('.media-crop-tiles')).toBeVisible()
      },
    },
    {
      name: 'media trash',
      url: '/admin/media?trash=1',
      act: (p) => p.getByRole('checkbox').nth(1).check({ force: true }),
    },
    ...tab(
      'system',
      'users',
      'transfer',
      'references',
      'delivery',
      'paths',
      'replication',
      'migrations',
      'events',
      'images',
      'settings',
      'redirects',
    ),
    {
      name: 'restore without a date',
      url: '/admin/system?tab=replication',
      act: async (p) => {
        await p.locator('.replication .ui-time__input').first().fill('10:00')
        await p.locator('.replication .ui-time__input').first().blur()
        await expect(p.getByText(/^Datum fehlt/)).toBeVisible()
      },
    },
    {
      name: 'new user',
      url: '/admin/system?tab=users',
      act: (p) => p.getByRole('button', { name: 'Benutzer anlegen' }).first().click(),
    },
    ...tab('insights', 'live', 'config', 'modules', 'pipelines', 'graph', 'triggers', 'contracts'),
    {
      name: 'module in the graph',
      url: '/admin/insights?tab=graph',
      widths: [1440, 1050],
      act: (p) => p.locator('.insights-graph-node').first().click(),
    },
  ]
}

function fields(seed: Seed): Record<string, unknown> {
  const from = Date.parse('2027-03-01T09:00:00Z')
  const to = Date.parse('2027-03-02T16:00:00Z')
  const target = { type: 'internal', collection: 'pages', id: seed.about, label: 'Kontakt' }
  return {
    text: 'Ein Text',
    lines: 'Eins\nZwei',
    prose: '<p>Hallo <strong>Welt</strong></p>',
    slug: 'adresse',
    count: 7,
    active: true,
    starts: from,
    day: from,
    zone: 'Europe/Berlin',
    doors: '09:30',
    period: { from, to },
    days: { from, to },
    hours: { from: '09:00', to: '17:00' },
    align: 'left',
    tone: 'calm',
    share: ['mail', 'print'],
    target,
    picture: seed.photo,
    pictures: [seed.photo, seed.spare],
    page: seed.about,
    pages: [seed.about, seed.team],
    rows: [
      { title: 'Eins', count: 1, when: from, target, active: true },
      { title: 'Zwei', count: 2, when: null, target: { type: 'external', url: 'https://example.com' }, active: false },
    ],
  }
}

async function openMessages(page: Page): Promise<void> {
  const items = ['shop.short', 'transfer.finished'].map((type, n) => ({
    id: `line-${n}`,
    type,
    params: { kind: 'import', failed: 0, total: 9 },
    createdAt: Date.UTC(2026, 0, 5),
    read: n > 0,
  }))
  await page.route(
    (url) => url.pathname === '/api/admin/inbox',
    (route) => route.fulfill({ json: { items, total: items.length, unread: 1 } }),
  )
  await page.locator('.admin-bell:visible').click()
  await expect(page.locator('.bell-row')).toHaveCount(items.length)
}

test('controls in one row share their edges, and what stands beside them shares their centre', async ({
  page,
  seed,
  adminApi,
}) => {
  test.setTimeout(720_000)
  page.setDefaultTimeout(15_000)
  await page.addInitScript(() => localStorage.clear())
  await declareSingles(page)
  const pages: string[] = []
  const posts: string[] = []
  const media: string[] = []
  try {
    const draft = idOf(
      await adminApi.call('POST', '/pages', {
        locale: 'de',
        slug: 'bedienzeilen',
        title: 'Bedienzeilen',
        status: 'draft',
        body: [
          {
            id: 'l1',
            type: 'hero',
            props: {
              heading: 'Willkommen',
              image: seed.photo,
              cta: { type: 'internal', collection: 'pages', id: seed.about, label: 'Kontakt' },
            },
          },
          { id: 'l2', type: 'prose', props: { body: '<h2>Seit 2009</h2><p>Ein Absatz.</p>' } },
          {
            id: 'l6',
            type: 'columns',
            props: { ratio: '1-1' },
            slots: { left: [{ id: 'l6a', type: 'prose', props: { body: '<p>Links</p>' } }], right: [] },
          },
          { id: 'l3', type: 'event', props: { heading: 'Tag der offenen Tür', doors: '09:30' } },
          { id: 'l4', type: 'fields', props: fields(seed) },
          { id: 'l5', type: 'fields', props: {} },
        ],
      }),
    )
    pages.push(draft)
    const gone = idOf(
      await adminApi.call('POST', '/pages', {
        locale: 'de',
        slug: 'bedienzeilen-weg',
        title: 'Weg',
        status: 'draft',
        body: [],
      }),
    )
    pages.push(gone)
    await adminApi.call('DELETE', `/pages/${gone}`)
    for (const n of [1, 2])
      posts.push(
        idOf(
          await adminApi.call('POST', '/blog', {
            locale: 'de',
            slug: `bedienzeile-${n}`,
            title: `Zeile ${n}`,
            status: 'draft',
            body: [],
          }),
        ),
      )
    media.push(idOf(await adminApi.upload('bedienzeile.png', gradientPng(60, 40, [10, 120, 200], [200, 10, 90]))))
    await adminApi.call('POST', '/media/trash', { ids: media })

    const broken = new Map<string, string>()
    const excused = new Set<string>()
    let compared = 0
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 })
      for (const view of viewsOf(seed, draft)) {
        if (view.widths?.includes(width) === false) continue
        await test.step(`${view.name} at ${width}`, async () => {
          await page.goto(view.url)
          await quiet(page)
          await view.act?.(page)
          await quiet(page)
          await page.mouse.move(0, 0)
          const report = await controlLines(page, EXCEPTIONS)
          expect.soft(report.compared, `${view.name} at ${width} has rows`).toBeGreaterThan(0)
          for (const line of report.broken) if (!broken.has(line)) broken.set(line, `${view.name} at ${width}: ${line}`)
          for (const element of report.excused) excused.add(element)
          compared += report.compared
        })
      }
    }
    expect([...broken.values()]).toEqual([])
    expect(
      EXCEPTIONS.filter((exception) => !excused.has(exception.element)).map(
        (exception) => `no longer needed: ${exception.element} (${exception.reason})`,
      ),
    ).toEqual([])
    expect(compared).toBeGreaterThan(1000)
  } finally {
    await adminApi.raw('DELETE', `/pages/${pages[0] ?? ''}`)
    for (const id of posts) await adminApi.raw('DELETE', `/blog/${id}`)
    await purgeTrashed(adminApi, pages)
    await adminApi.raw('POST', '/media/trash/purge', { ids: media })
  }
})

test('the check of the lines sees a shifted icon in a menu, a notice whose icon left its text and a button that outgrew its exception', async ({
  page,
  seed,
}) => {
  const restyle = (selector: string, style: string): Promise<void> =>
    page
      .locator(selector)
      .filter({ visible: true })
      .first()
      .evaluate((el, rules) => {
        if (el instanceof HTMLElement || el instanceof SVGElement) el.style.cssText = rules
      }, style)
  const broken = async (): Promise<string[]> => (await controlLines(page, EXCEPTIONS)).broken

  await page.goto('/admin')
  await quiet(page)
  await page.locator('.admin-bell:visible').evaluate((bell) => {
    const count = Object.assign(document.createElement('span'), {
      className: 'ui-badge admin-bell__count',
      textContent: '3',
    })
    count.dataset.variant = 'counter'
    bell.querySelector('.admin-bell__count')?.remove()
    bell.append(count)
  })
  await expect(page.locator('.admin-bell__count')).toBeVisible()
  await page.locator('.admin-account__trigger:visible').click()
  await expect(page.getByRole('menuitem').first()).toBeVisible()
  expect(await broken()).toEqual([])
  await restyle('[role=menuitem] svg', 'position: relative; top: 4px')
  expect(await broken()).toEqual([expect.stringMatching(/^inside div\.ui-menu__item.* differs in centre by 4$/)])

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/admin/insights?tab=graph')
  await quiet(page)
  expect(await broken()).toEqual([])
  await restyle('.insights-graph__phone-hint', 'display: block')
  expect(await broken()).toEqual([expect.stringMatching(/^notice div\.ui-alert.* is not on the first line/)])

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/admin/pages/${seed.about}?locale=de`)
  await quiet(page)
  expect(await broken()).toEqual([])
  await restyle('.block-preview-bar .ui-button--icon-sm', 'block-size: 34px')
  expect((await broken()).join('\n')).toMatch(/is 34 high, its exception allows 26/)
})
