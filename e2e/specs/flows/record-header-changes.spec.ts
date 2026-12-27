import type { Page, Route } from '@playwright/test'
import { EXTRA_PORTS } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { quiet } from '../../support/quiet.ts'
import {
  COLLEAGUES,
  ENTRIES,
  LONG,
  headerSite,
  onPages,
  oneRow,
  open,
  positions,
  settled,
} from '../../support/record-header.ts'

const site = headerSite(EXTRA_PORTS.recordHeaderChanges, 'record-header-changes')

test.use({ baseURL: site.url, storageState: { cookies: [], origins: [] } })

test.beforeAll(async () => {
  await site.start()
})

test.afterAll(async () => {
  await site.stop()
})

async function held(page: Page): Promise<() => void> {
  let release = (): void => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(/\/api\/(admin\/)?(pages|blog)\/[^/?]+(\/working-copy)?(\?.*)?$/, async (route: Route) => {
    if (route.request().method() !== 'GET') await gate
    await route.continue()
  })
  return release
}

for (const [label, index] of [
  ['a draft', 0],
  ['a live entry with a working copy', 5],
] as const) {
  test(`neither grows nor moves an action between the save states of ${label}`, async ({ page }) => {
    test.setTimeout(180_000)
    await site.signIn(page)
    for (const width of [1100, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 })
      await open(page, site.paths[index] ?? '')
      const button = page.locator('.record-actions button[type=submit]')
      const rest = await oneRow(page, `${width} at rest`)
      await expect(button).toHaveAttribute('data-state', 'saved')
      const size = (await button.boundingBox())?.width
      const same = async (state: string): Promise<void> => {
        expect(await oneRow(page, `${width} ${state}`), `${width} ${state}`).toEqual(rest)
        expect((await button.boundingBox())?.width, `${width} ${state}: width of the save button`).toBe(size)
      }
      await page.getByRole('textbox', { name: 'Titel', exact: true }).fill(`${LONG} ${width}`)
      await expect(button).toHaveAttribute('data-state', 'save')
      await expect(button).toBeEnabled()
      await same('unsaved')
      const release = await held(page)
      await button.click()
      await expect(button).toHaveAttribute('data-state', 'saving')
      await same('saving')
      release()
      await expect(button).toHaveAttribute('data-state', 'saved')
      await expect(button).toBeFocused()
      await same('just saved')
      await page.unrouteAll({ behavior: 'wait' })
      await page.route(/\/presence(\?.*)?$/, (route) => route.fulfill({ json: { present: [] } }))
      await open(page, site.paths[index] ?? '')
      await same('without colleagues')
      await page.unrouteAll({ behavior: 'wait' })
      await page.route(/\/presence(\?.*)?$/, (route) => route.fulfill({ json: { present: COLLEAGUES } }))
    }
  })
}

test('reaches the folded actions by keyboard and keeps focus when an action folds away', async ({ page }) => {
  await site.signIn(page)
  await page.setViewportSize({ width: 1920, height: 900 })
  await open(page, site.paths[0] ?? '')
  await page.locator('.record-actions').getByRole('button', { name: 'Duplizieren' }).focus()
  await page.setViewportSize({ width: 1100, height: 900 })
  const more = page.locator('.record-actions__more')
  await expect(more).toBeFocused()
  await settled(page)
  await page.keyboard.press('Enter')
  for (const name of ['Duplizieren', 'Löschen', 'Versionen'])
    await expect(page.getByRole('menuitem', { name, exact: true })).toBeVisible()
  await expect(page.locator('.record-actions button[aria-label="Versionen"]')).toBeHidden()
  const remove = page.getByRole('menuitem', { name: 'Löschen', exact: true })
  await expect(remove).toHaveClass(/ui-menu__item--danger/)
  await remove.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(more).toBeFocused()
})

const SAVE_WIDTHS = [320, 390, 641, 700, 800, 999, 1000, 1040, 1100, 1440]

async function places(page: Page): Promise<{ height: number; buttons: Record<string, string> }> {
  await settled(page)
  return page
    .locator('main header.admin-bar')
    .first()
    .evaluate((bar) => ({
      height: Math.round(bar.getBoundingClientRect().height),
      buttons: Object.fromEntries(
        Array.from(bar.querySelectorAll<HTMLElement>('.record-actions button, .record-actions a'))
          .filter(
            (element) =>
              element.getBoundingClientRect().width > 1 && element.closest('[inert], .record-actions__status') === null,
          )
          .map((element) => {
            const box = element.getBoundingClientRect()
            const name = element.matches('[type=submit]')
              ? 'save'
              : (element.getAttribute('data-test') ??
                element.getAttribute('aria-label') ??
                element.textContent?.trim() ??
                '')
            return [name, `${String(Math.round(box.left))},${String(Math.round(box.top))}`]
          }),
      ),
    }))
}

const SAVED_TITLES = [
  ['a long title', LONG, LONG],
  ['a short title', 'Kurz', 'Ein deutlich längerer neuer Titel'],
] as const

for (const [[name, kind, type], [size, stored, typed]] of (
  [
    ['a live entry', 'live', 'blog'],
    ['a draft', 'draft', 'pages'],
    ['a published page', 'published', 'pages'],
  ] as const
).flatMap((entry) => SAVED_TITLES.map((titles) => [entry, titles] as const))) {
  test(`moves no button and keeps the height of the head at the first save of ${name} with ${size}`, async ({
    page,
    csp,
  }) => {
    test.setTimeout(300_000)
    await onPages(page, csp, SAVE_WIDTHS, async (page, width) => {
      await site.signIn(page, [])
      await page.setViewportSize({ width, height: 900 })
      await open(page, await site.create({ kind, type, title: stored }))
      if (kind === 'live' && width > 640) {
        const apply = page.locator('.record-actions [data-test=working-copy-apply]')
        await expect(apply).toBeDisabled()
        await apply.locator('..').focus()
        await expect(page.getByRole('tooltip')).toContainText('Noch keine Arbeitskopie gespeichert')
        await apply.locator('..').blur()
        await expect(page.getByRole('tooltip')).toHaveCount(0)
      }
      const before = await places(page)
      const title = page.getByRole('textbox', { name: 'Titel', exact: true })
      if (!(await title.isVisible())) await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click()
      await title.fill(`${typed} ${String(width)}`)
      const save = page.locator('.record-actions button[type=submit]')
      await save.click()
      await expect(save).toHaveAttribute('data-state', 'saved')
      expect.soft(await places(page), `${kind} at ${String(width)}`).toEqual(before)
    })
  })
}

test('keeps the borrowed title of a missing translation whole beside its language', async ({ page }) => {
  await site.signIn(page)
  await page.setViewportSize({ width: 1100, height: 900 })
  const path = await site.create({ kind: 'draft', type: 'pages', title: 'Sommerfest im Garten' })
  await open(page, path.replace('locale=de', 'locale=en'))
  await expect(page.locator('.record-title .title-locale')).toHaveText('DE')
  for (const width of [1100, 1200, 1280, 1440, 1680]) {
    await page.setViewportSize({ width, height: 900 })
    expect.soft((await settled(page)).cut, `the title is cut at ${String(width)}`).toBe(false)
  }
})

for (const [word, change] of [
  ['Auslieferung wartet', null],
  ['Neu-Rendern fehlgeschlagen', { state: 'live', stale: true, staleFailed: true }],
] as const) {
  test(`stays one row when the delivery reads "${word}"`, async ({ page }) => {
    await site.signIn(page)
    await page.route(/\/publish-status\//, async (route) => {
      const response = await route.fetch()
      const entries: unknown = await response.json()
      await route.fulfill({
        json:
          change === null || !Array.isArray(entries) ? [] : entries.map((entry: object) => ({ ...entry, ...change })),
      })
    })
    for (const index of [2, 5]) {
      await page.setViewportSize({ width: 1100, height: 900 })
      await open(page, site.paths[index] ?? '')
      await expect(page.locator('.editor-status-live')).toHaveText(word)
      for (const width of [1100, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 })
        await oneRow(page, `${word}, ${ENTRIES[index]?.kind ?? ''} at ${width}`)
      }
    }
  })
}

test('stays one row when a draft shows an older version than the stored one', async ({ page }) => {
  await site.signIn(page)
  const path = await site.create({ kind: 'draft', type: 'pages', title: LONG })
  const id = /pages\/([^?]+)/.exec(path)?.[1] ?? ''
  await page.setViewportSize({ width: 1100, height: 900 })
  await open(page, path)
  const title = page.getByRole('textbox', { name: 'Titel', exact: true })
  await title.fill('Eigene Fassung')
  await site.admin.call(
    'PATCH',
    `/pages/${id}?expectedUpdatedAt=${String(await site.admin.versionOf(`/pages/${id}?locale=de`))}`,
    { locale: 'de', title: 'Fremde Fassung' },
  )
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(page.locator('.stored-change')).toBeVisible()
  await title.focus()
  await page.keyboard.press('Control+z')
  await expect(page.locator('.record-actions .editor-status')).toHaveAttribute('data-state', 'behind')
  for (const width of [1100, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await oneRow(page, `older version at ${width}`)
  }
})

test('hands the focus of the page link to More when the link folds', async ({ page }) => {
  await site.signIn(page)
  await page.setViewportSize({ width: 2400, height: 900 })
  await open(page, site.paths[2] ?? '')
  await page.locator('.editor-status-open').focus()
  await page.setViewportSize({ width: 1100, height: 900 })
  await expect(page.locator('.record-actions__more')).toBeFocused()
})

test('hands the focus of an action to More when the window shrinks to the phone header', async ({ page }) => {
  await site.signIn(page, [])
  await page.setViewportSize({ width: 2400, height: 900 })
  await open(page, site.paths[2] ?? '')
  const actions = page.locator('.record-actions')
  for (const name of ['Versionen', 'Duplizieren', 'Löschen', 'Zurückziehen']) {
    await page.setViewportSize({ width: 2400, height: 900 })
    await actions.getByRole('button', { name, exact: true }).focus()
    await page.setViewportSize({ width: 600, height: 900 })
    await expect(page.locator('.record-actions__more-phone, .record-actions__menu-phone > button'), name).toBeFocused()
  }
})

test('shows the progress of a folded workflow step on More', async ({ page }) => {
  await site.signIn(page)
  await page.setViewportSize({ width: 1100, height: 900 })
  await open(page, await site.create({ kind: 'live', type: 'blog', title: LONG }))
  let release = (): void => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(/\/transitions\//, async (route) => {
    await gate
    await route.continue()
  })
  const more = page.locator('.record-actions__more')
  await more.click()
  await page.getByRole('menuitem', { name: 'Zurückziehen', exact: true }).click()
  const dialog = page.getByRole('dialog')
  if (await dialog.isVisible()) await dialog.getByRole('button', { name: 'Zurückziehen', exact: true }).click()
  await expect(more).toHaveAttribute('aria-busy', 'true')
  release()
})

test('reaches the enabled Save and Publish in one tab stop each, with their full names in a tooltip', async ({
  page,
}) => {
  await site.signIn(page)
  await page.setViewportSize({ width: 1000, height: 900 })
  await open(page, await site.create({ kind: 'copy', type: 'blog', title: LONG }))
  await page.locator('.rail__toggle').click()
  const save = page.locator('.record-actions button[type=submit]')
  const apply = page.locator('.record-actions [data-test=working-copy-apply]')
  await expect(save).toHaveText('Gespeichert')
  await page.locator('.record-actions__more').focus()
  const stops: boolean[] = []
  for (let step = 0; step < 6; step += 1) {
    await page.keyboard.press('Tab')
    stops.push(
      await page.evaluate(() => {
        const active = document.activeElement
        return active?.matches('.ui-disabled-hint') === true && active.querySelector('button:not(:disabled)') !== null
      }),
    )
  }
  expect(stops, 'a stop on the wrapper of an enabled button').not.toContain(true)
  await apply.focus()
  await expect(page.getByRole('tooltip')).toContainText('Arbeitskopie veröffentlichen')
  await page.getByRole('textbox', { name: 'Titel', exact: true }).fill(`${LONG} tab`)
  await save.focus()
  await expect(page.getByRole('tooltip')).toContainText('Arbeitskopie speichern')
  await apply.focus()
  await expect(page.getByRole('tooltip')).toContainText('Arbeitskopie veröffentlichen')
  const back = await page.locator('.record-title__back').boundingBox()
  expect(Math.min(back?.width ?? 0, back?.height ?? 0)).toBeGreaterThanOrEqual(24)
})

test('keeps the state badge while the delivery word folds and Save its word, and drops the word of Publish at 1100 px beside the open rail', async ({
  page,
}) => {
  await site.signIn(page)
  await page.route(/\/publish-status\//, async (route) => {
    const entries: unknown = await (await route.fetch()).json()
    await route.fulfill({
      json: Array.isArray(entries)
        ? entries.map((entry: object) => ({ ...entry, state: 'live', stale: true, staleFailed: true }))
        : [],
    })
  })
  await page.setViewportSize({ width: 1100, height: 900 })
  await open(page, site.paths[5] ?? '')
  const badge = page.locator('.record-actions .editor-status-pill')
  const word = page.locator('.record-actions .editor-status__word')
  await expect(word).toHaveText('Neu-Rendern fehlgeschlagen')
  for (const rail of [false, true]) {
    if (rail) await page.locator('.rail__toggle').click()
    for (const width of rail ? [1100, 1280] : [1100, 1200]) {
      await page.setViewportSize({ width, height: 900 })
      await settled(page)
      await expect(badge).toHaveText('Veröffentlicht')
      await expect(badge).toBeVisible()
      const short = rail && width === 1100
      await expect(page.locator('.record-actions button[type=submit]')).toHaveText('Gespeichert')
      await expect(page.locator('.record-actions [data-test=working-copy-apply]')).toHaveText(
        short ? '' : 'Veröffentlichen',
      )
    }
  }
  await page.setViewportSize({ width: 1100, height: 900 })
  await page.addStyleTag({ content: 'main header.admin-bar .record-actions * { letter-spacing: 6px !important }' })
  await page.setViewportSize({ width: 1101, height: 900 })
  await expect(page.locator('.record-actions .editor-status-live')).toHaveClass(/ui-badge--wordless/)
  await expect(badge).toBeVisible()
  const [before, after] = await page.locator('.record-actions .editor-status-live').evaluate((live) => {
    const [box, icon] = [live.getBoundingClientRect(), live.querySelector('.ui-badge__icon')!.getBoundingClientRect()]
    return [icon.left - box.left, box.right - icon.right] as const
  })
  expect(after, 'room beside the icon alone').toBeCloseTo(before, 0)
  await page.unrouteAll({ behavior: 'wait' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page, site.paths[0] ?? '')
  await expect(badge).toHaveText('Entwurf')
  await expect(page.locator('.record-actions .editor-status-live')).toHaveCount(0)
})

test('hands the focus to More when the window shrinks across 1100 px', async ({ page }) => {
  await site.signIn(page)
  for (const name of ['Abbrechen', 'Versionen']) {
    await page.setViewportSize({ width: 1920, height: 900 })
    await open(page, site.paths[0] ?? '')
    await page.locator('.record-actions').getByRole('button', { name, exact: true }).focus()
    await page.setViewportSize({ width: 1024, height: 900 })
    await expect(page.locator('.record-actions__more'), name).toBeFocused()
  }
})

test('says once that a save of a live entry went into the working copy, and then only that it is not live', async ({
  page,
}) => {
  await site.signIn(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page, await site.create({ kind: 'live', type: 'blog', title: 'Gerade gespeichert' }))
  await page.locator('.record-actions .editor-status-sr').evaluate((region) => {
    new MutationObserver(() => {
      document.body.dataset.said = `${document.body.dataset.said ?? ''}${region.textContent ?? ''}\n`
    }).observe(region, { childList: true, characterData: true, subtree: true })
  })
  await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('Gerade gespeichert, neu')
  await page.locator('.record-actions button[type=submit]').click()
  await expect(page.locator('.record-actions button[type=submit]')).toHaveText('Gespeichert')
  await expect(
    page.locator('.record-actions .editor-status-copy:not([aria-hidden]) .editor-status-copy__badge'),
  ).toHaveText('Änderungen nicht live')
  const said = (await page.evaluate(() => document.body.dataset.said ?? '')).split('\n').filter(Boolean)
  expect(said.filter((text) => !/werden gespeichert|Ungespeichert|nicht gespeichert/i.test(text))).toEqual([
    expect.stringMatching(/^Als Arbeitskopie gespeichert/),
  ])
})

for (const [stopped, field, typed] of [
  ['an empty field at the top', 'title', ''],
  ['a time that is none far down', 'doors', '25:99'],
] as const) {
  test(`keeps the stopping field in view after a publish that ${stopped} stopped on a phone`, async ({ page }) => {
    await site.signIn(page, [])
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page, await site.create({ kind: 'copy', type: 'blog', title: LONG }))
    await page.locator('.editor3__switch').getByText('Bearbeiten').click()
    const input = page.locator(`[data-field-key="${field}"] input:not([type=hidden])`).first()
    await input.fill(typed)
    await input.blur()
    await page.locator('.record-actions__menu-phone > button').click()
    await page.getByRole('menuitem', { name: /eröffentlichen/ }).click()
    const refusal = page.locator('.editor__error')
    await expect(refusal).toBeVisible()
    await expect(input).toBeFocused()
    await quiet(page)
    await expect(input).toBeInViewport({ ratio: 1 })
    await refusal.scrollIntoViewIfNeeded()
    await expect(refusal).toBeInViewport({ ratio: 1 })
  })
}

test('keeps an empty field the server named far down in view on a phone', async ({ page }) => {
  await site.signIn(page, [])
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, await site.create({ kind: 'copy', type: 'blog', title: LONG }))
  await page.route(/\/working-copy\/apply/, (route) =>
    route.fulfill({
      status: 422,
      json: {
        error: 'incomplete',
        code: 'VALIDATION',
        retryable: false,
        details: { reason: 'incomplete', gaps: [{ locale: 'de', paths: ['/doors'], total: 1 }], total: 1 },
      },
    }),
  )
  await page.locator('.editor3__switch').getByText('Bearbeiten').click()
  await page.locator('.record-actions__menu-phone > button').click()
  await page.getByRole('menuitem', { name: /eröffentlichen/ }).click()
  const refusal = page.locator('.editor__notices .ui-alert').filter({ hasText: 'nicht veröffentlicht' })
  const input = page.locator('[data-field-key="doors"] input:not([type=hidden])').first()
  await expect(refusal).toBeVisible()
  await expect(input).toBeFocused()
  await quiet(page)
  await expect(input).toBeInViewport({ ratio: 1 })
  await refusal.scrollIntoViewIfNeeded()
  await expect(refusal).toBeInViewport({ ratio: 1 })
})

test('gives the title the room of the change badge until that badge is there, without moving a button', async ({
  page,
}) => {
  await site.signIn(page, [])
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page, await site.create({ kind: 'live', type: 'blog', title: LONG }))
  await settled(page)
  const slot = page.locator('.record-actions .editor-status-copy')
  await expect(slot).toHaveAttribute('aria-hidden', 'true')
  await expect(slot).toHaveCSS('position', 'absolute')
  const before = await settled(page)
  const buttons = await positions(page)
  const badge = await page.locator('.record-actions .editor-status-pill').boundingBox()
  await page.getByRole('textbox', { name: 'Titel', exact: true }).fill(`${LONG} neu`)
  await expect(slot).not.toHaveAttribute('aria-hidden', 'true')
  const after = await settled(page)
  expect(await positions(page)).toEqual(buttons)
  expect(after.actions).toEqual(before.actions)
  expect((await page.locator('.record-actions .editor-status-pill').boundingBox())?.x).toBe(badge?.x)
  expect(after.title, 'the title gives way').toBeLessThan(before.title)
})

for (const width of [1440, 1100, 800, 390]) {
  test(`keeps the publication state in place while the delivery of a publish is waited for at ${String(width)} px`, async ({
    page,
  }) => {
    await site.signIn(page, [])
    await page.setViewportSize({ width, height: 900 })
    const path = await site.create({ kind: 'copy', type: 'blog', title: 'Sommerfest' })
    const docId = path.split('/')[3]!.split('?')[0]!
    let delivered = true
    await page.route(/\/publish-status\//, (route) =>
      route.fulfill({
        json: delivered
          ? [
              {
                type: 'blog',
                docId,
                locale: 'de',
                state: 'live',
                path: '/sommerfest',
                error: null,
                publishedAt: Date.now(),
                updatedAt: Date.now(),
                sourceUpdatedAt: Date.now(),
                stale: false,
                staleSince: null,
                staleFailed: false,
                staleError: null,
                dependencies: 1,
                withheld: null,
              },
            ]
          : [],
      }),
    )
    await page.route(/\/working-copy\/apply/, async (route) => {
      const response = await route.fetch()
      const answer: unknown = await response.json()
      await route.fulfill({
        response,
        json: Object.assign({}, answer, { _events: { pipelines: [{ pipeline: 'publishBlog', status: 'queued' }] } }),
      })
    })
    await open(page, path)
    await settled(page)
    const state = page.locator('.record-actions .editor-status-pill')
    const waiting = page.locator('.record-actions .editor-status-live')
    await expect(waiting).toHaveCount(0)
    const before = (await state.boundingBox())?.x
    delivered = false
    if (width < 640) {
      await page.locator('.record-actions__menu-phone > button').click()
      await page.getByRole('menuitem', { name: /^Veröffentlichen/ }).click()
    } else await page.locator('.record-actions [data-test=working-copy-apply]').click()
    await expect(waiting).toHaveText('Auslieferung wartet')
    await settled(page)
    expect((await state.boundingBox())?.x, 'while the delivery waits').toBe(before)
    const lamp = (await waiting.boundingBox())!.x
    if (width >= 1100) expect(lamp).toBeLessThan(before!)
    else expect(lamp).toBeGreaterThan(before!)
    delivered = true
    await expect(waiting).toHaveCount(0, { timeout: 60_000 })
    await settled(page)
    expect((await state.boundingBox())?.x, 'after the delivery').toBe(before)
  })
}

test('shows the change badge on the line of the state on a phone, with no empty row before and no taller head after', async ({
  page,
}) => {
  await site.signIn(page, [])
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 844 })
    await open(page, await site.create({ kind: 'live', type: 'blog', title: LONG }))
    await settled(page)
    const head = () =>
      page
        .locator('main header.admin-bar')
        .first()
        .evaluate((bar) => {
          const box = bar.getBoundingClientRect()
          const shown = Array.from(bar.querySelectorAll('.editor-status-group > *'))
            .filter((part) => part.checkVisibility({ opacityProperty: true }))
            .map((part) => part.getBoundingClientRect())
            .filter((part) => part.width > 2)
          return { height: box.height, below: box.bottom - Math.max(...shown.map((part) => part.bottom)) }
        })
    const before = await head()
    expect(before.below, `${String(width)}: room below the state`).toBeLessThan(16)
    await page.locator('.editor3__switch').getByText('Bearbeiten').click()
    await page.getByRole('textbox', { name: 'Titel', exact: true }).fill(`${LONG} neu`)
    await expect(page.locator('.record-actions .editor-status-copy__badge')).toBeVisible()
    await settled(page)
    expect((await head()).height, `${String(width)}: height of the head`).toBe(before.height)
    await expect(page.locator('.record-actions .editor-status-pill')).toHaveText('Veröffentlicht')
  }
})

test('keeps the open menu as it is while the window changes, and folds once it is closed', async ({ page }) => {
  await site.signIn(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page, site.paths[0] ?? '')
  await settled(page)
  const more = page.locator('.record-actions__more')
  await more.click()
  const items = page.getByRole('menuitem')
  const shown = await items.allInnerTexts()
  await items.last().focus()
  await page.setViewportSize({ width: 1100, height: 900 })
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  expect(await items.allInnerTexts()).toEqual(shown)
  await expect(items.last()).toBeFocused()
  await page.keyboard.press('Escape')
  await more.click()
  await expect.poll(async () => (await items.allInnerTexts()).length).toBeGreaterThan(shown.length)
})

test('leaves full screen to show why a save was refused, and goes to the field', async ({ page }) => {
  await site.signIn(page, [])
  for (const size of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size)
    await page.goto('/admin/team/new?locale=de')
    await page.locator('[data-rt-fullscreen]').click()
    const dialog = page.getByRole('dialog')
    await dialog.locator('.ProseMirror').click()
    await page.keyboard.type('Text ohne Namen')
    await dialog.locator('button[type=submit]').click()
    await expect(dialog).toBeHidden()
    await expect(page.locator('input[aria-invalid=true]')).toBeFocused()
    page.once('dialog', (question) => void question.accept())
  }
})
