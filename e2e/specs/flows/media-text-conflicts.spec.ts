import type { Browser, Locator, Page, Response } from '@playwright/test'
import { idOf, type Api } from '../../support/api.ts'
import { violations } from '../../support/axe.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test, type CspWatch } from '../../support/fixtures.ts'
import { gradientPng } from '../../support/png.ts'

test.use({ storageState: ADMIN_STATE })

const MERGED_TOAST =
  'Gespeichert. Änderungen, die inzwischen an anderer Stelle gespeichert wurden, sind erhalten geblieben.'
const ALT = { name: 'Alternativtext', exact: true } as const
const VERSIONS = { name: 'Fassung für Alternativtext (DE)', exact: true } as const
const NOT_YET = 'Ihre Texte sind noch nicht gespeichert'
const GONE = 'Ihre Eingaben wurden nicht gespeichert: Diese Datei wurde inzwischen gelöscht.'

async function secondEditor(browser: Browser, baseURL: string | undefined, csp: CspWatch): Promise<Page> {
  const context = await browser.newContext({
    storageState: ADMIN_STATE,
    ...(baseURL === undefined ? {} : { baseURL }),
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    viewport: { width: 1440, height: 900 },
  })
  csp.context(context)
  return context.newPage()
}

async function upload(api: Api, name: string): Promise<string> {
  const id = idOf(await api.upload(name, gradientPng(320, 200, [40, 90, 160], [220, 160, 60])))
  await api.write('PATCH', `/media/${id}`, { locale: 'de', alt: 'Hafen' })
  return id
}

async function select(page: Page, name: string): Promise<Locator> {
  await page.goto('/admin/media')
  await page.getByRole('button', { name }).first().click()
  const column = page.getByRole('complementary', { name: 'Dateidetails' })
  await expect(column.getByRole('textbox', ALT)).toHaveValue('Hafen')
  return column
}

async function openViewer(page: Page, name: string): Promise<Locator> {
  const column = await select(page, name)
  await column.getByRole('button', { name: 'Alle Details' }).click()
  const viewer = page.getByRole('dialog', { name })
  await expect(viewer.getByRole('textbox', ALT)).toHaveValue('Hafen')
  return viewer
}

const answerOf = (page: Page, id: string): Promise<Response> =>
  page.waitForResponse(
    (response) => response.request().method() === 'PATCH' && new URL(response.url()).pathname === `/api/media/${id}`,
  )

async function tabTo(page: Page, target: Locator): Promise<void> {
  const focused = (): Promise<boolean> => target.evaluate((el) => el === document.activeElement)
  for (let step = 0; step < 8 && !(await focused()); step++) await page.keyboard.press('Tab')
  await expect(target).toBeFocused()
}

const conflictOf = (page: Page): Locator => page.getByRole('dialog', { name: 'Inzwischen geändert' })

test('two people changing the same alternative text in the detail column: the second one compares and chooses, by keyboard alone', async ({
  page,
  browser,
  baseURL,
  csp,
  adminApi,
}) => {
  const name = 'gleicher-alternativtext.png'
  const id = await upload(adminApi, name)
  const other = await secondEditor(browser, baseURL, csp)
  try {
    const mine = await select(page, name)
    const theirs = await select(other, name)
    await theirs.getByRole('textbox', ALT).fill('Hafen im Winter')
    const stored = answerOf(other, id)
    await theirs.getByRole('button', { name: 'Speichern' }).click()
    expect((await stored).status()).toBe(200)

    await mine.getByRole('textbox', ALT).fill('Hafen bei Nacht')
    const refused = answerOf(page, id)
    const saveButton = mine.getByRole('button', { name: 'Speichern' })
    await saveButton.focus()
    await page.keyboard.press('Enter')
    expect((await refused).status()).toBe(409)

    const conflict = conflictOf(page)
    await expect(conflict).toContainText(`„${name}“ wurde inzwischen an anderer Stelle gespeichert`)
    await expect(conflict).toContainText('Hafen im Winter')
    await expect(conflict).toContainText('Hafen bei Nacht')
    expect(await violations(page)).toEqual([])
    expect((await adminApi.call('GET', `/media/${id}?locale=de`)).alt).toBe('Hafen im Winter')

    await page.keyboard.press('Escape')
    await expect(conflict).toHaveCount(0)
    await expect(mine.getByRole('textbox', ALT)).toHaveValue('Hafen bei Nacht')
    await expect(mine.getByRole('alert')).toContainText(NOT_YET)
    await expect(saveButton).toBeFocused()

    await page.keyboard.press('Enter')
    await expect(conflict).toBeVisible()
    const versions = conflict.getByRole('group', VERSIONS)
    await tabTo(page, versions.getByRole('button', { name: 'Gespeicherte Fassung' }))
    await page.keyboard.press('ArrowRight')
    await expect(versions.getByRole('button', { name: 'Ihre Fassung' })).toBeFocused()
    await page.keyboard.press('Space')
    const written = answerOf(page, id)
    const apply = conflict.getByRole('button', { name: 'Übernehmen und speichern' })
    await tabTo(page, apply)
    await page.keyboard.press('Enter')
    expect((await written).status()).toBe(200)
    await expect(conflict).toHaveCount(0)
    expect((await adminApi.call('GET', `/media/${id}?locale=de`)).alt).toBe('Hafen bei Nacht')
    await expect(mine.getByRole('button', { name: 'Änderungen verwerfen' })).toHaveCount(0)
  } finally {
    await other.context().close()
    await adminApi.raw('DELETE', `/media/${id}`)
  }
})

test('the question lies over the file dialog: Escape closes only the question and returns the focus, the choice saves and closes both', async ({
  page,
  adminApi,
}) => {
  const name = 'frage-ueber-dialog.png'
  const id = await upload(adminApi, name)
  try {
    const viewer = await openViewer(page, name)
    await viewer.getByRole('textbox', ALT).fill('Hafen bei Nacht')
    await viewer.getByRole('textbox', { name: 'Titel', exact: true }).fill('Nachtaufnahme')
    await adminApi.write('PATCH', `/media/${id}`, {
      locale: 'de',
      alt: 'Hafen im Winter',
      description: 'Aus dem Archiv',
    })

    const saveButton = viewer.getByRole('button', { name: 'Speichern' })
    await saveButton.focus()
    await page.keyboard.press('Enter')
    const conflict = conflictOf(page)
    await expect(conflict).toBeVisible()
    await expect(conflict.getByRole('group', { name: /^Fassung für/ })).toHaveCount(1)
    const box = await conflict.boundingBox()
    if (box === null) throw new Error('the question has no box')
    expect(
      await conflict.evaluate((el, at) => el.contains(document.elementFromPoint(at.x, at.y)), {
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
      }),
    ).toBe(true)
    expect(await violations(page)).toEqual([])

    await page.keyboard.press('Escape')
    await expect(conflict).toHaveCount(0)
    await expect(viewer).toBeVisible()
    await expect(viewer.getByRole('textbox', ALT)).toHaveValue('Hafen bei Nacht')
    await expect(viewer.getByRole('alert')).toContainText(NOT_YET)
    await expect(saveButton).toBeFocused()

    await page.keyboard.press('Enter')
    await conflict.getByRole('group', VERSIONS).getByRole('button', { name: 'Gespeicherte Fassung' }).click()
    await conflict.getByRole('button', { name: 'Übernehmen und speichern' }).click()
    await expect(conflict).toHaveCount(0)
    await expect(viewer).toHaveCount(0)
    expect(await adminApi.call('GET', `/media/${id}?locale=de`)).toMatchObject({
      alt: 'Hafen im Winter',
      title: 'Nachtaufnahme',
      description: 'Aus dem Archiv',
    })
  } finally {
    await adminApi.raw('DELETE', `/media/${id}`)
  }
})

test('a new name, folder or other text stored meanwhile goes through without a question and stays', async ({
  page,
  adminApi,
}) => {
  const name = 'ohne-frage.png'
  const id = await upload(adminApi, name)
  try {
    const column = await select(page, name)
    await column.getByRole('textbox', ALT).fill('Hafen bei Nacht')
    await adminApi.call('PATCH', `/media/${id}`, { filename: 'umbenannt.png', folder: 'reise' })
    await adminApi.write('PATCH', `/media/${id}`, { locale: 'de', title: 'Hafen am Abend' })

    await column.getByRole('button', { name: 'Speichern' }).click()
    await expect(page.getByRole('region', { name: 'Benachrichtigungen' }).getByText(MERGED_TOAST)).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await adminApi.call('GET', `/media/${id}?locale=de`)).toMatchObject({
      alt: 'Hafen bei Nacht',
      title: 'Hafen am Abend',
      filename: 'umbenannt.png',
      folder: 'reise',
    })
  } finally {
    await adminApi.raw('DELETE', `/media/${id}`)
  }
})

test('a file deleted while its texts were edited in the file dialog says so, keeps the input to copy and offers nothing that would lose it', async ({
  page,
  adminApi,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const name = 'inzwischen-geloescht.png'
  const id = await upload(adminApi, name)
  const viewer = await openViewer(page, name)
  const alt = viewer.getByRole('textbox', ALT)
  await alt.fill('Hafen bei Nacht')
  await adminApi.call('POST', '/media/trash', { ids: [id] })

  await viewer.getByRole('button', { name: 'Speichern' }).focus()
  await page.keyboard.press('Enter')
  const gone = page.getByRole('dialog', { name: 'Datei gelöscht' })
  await expect(gone).toContainText(`„${name}“ wurde gelöscht`)
  await expect(gone).toContainText('Beim Verlassen dieser Ansicht gehen sie verloren.')
  await expect(gone.locator('.fix-line')).toHaveText(
    'Lösung: Eingaben kopieren. Liegt die Datei im Papierkorb, in einem anderen Tab dort wiederherstellen.',
  )
  expect((await gone.boundingBox())?.width).toBeLessThanOrEqual(520)
  await expect(gone.getByRole('button', { name: 'Weiter bearbeiten' })).toHaveCount(0)
  await tabTo(page, gone.getByRole('button', { name: 'Schließen' }).last())
  await page.keyboard.press('Enter')
  await expect(gone).toHaveCount(0)

  await expect(alt).toBeFocused()
  await expect(alt).toHaveValue('Hafen bei Nacht')
  await page.keyboard.type('x')
  await expect(alt).toHaveValue('Hafen bei Nacht')
  await alt.selectText()
  expect(await page.evaluate(() => document.getSelection()?.toString())).toBe('Hafen bei Nacht')
  await expect(viewer.getByRole('alert').filter({ hasText: GONE })).toHaveCount(1)
  await expect(viewer.getByRole('button', { name: 'Löschen' })).toBeDisabled()
  for (const label of ['Speichern', 'Datei ersetzen', 'Zuschneiden'])
    await expect(viewer.getByRole('button', { name: label })).toHaveCount(0)
  expect(await viewer.locator('.ui-dialog__body').evaluate((body) => body.scrollHeight - body.clientHeight)).toBe(0)
  expect(await violations(page)).toEqual([])
})

test('a file deleted while its texts were edited in the detail column says so, stays there to copy from and goes once the input is discarded', async ({
  page,
  adminApi,
}) => {
  const name = 'in-der-spalte-geloescht.png'
  const id = await upload(adminApi, name)
  const column = await select(page, name)
  const alt = column.getByRole('textbox', ALT)
  await alt.fill('Hafen bei Nacht')
  await adminApi.call('POST', '/media/trash', { ids: [id] })

  await column.getByRole('button', { name: 'Speichern' }).focus()
  await page.keyboard.press('Enter')
  const gone = page.getByRole('dialog', { name: 'Datei gelöscht' })
  await expect(gone).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(gone).toHaveCount(0)

  await expect(alt).toBeFocused()
  await page.keyboard.type('x')
  await expect(alt).toHaveValue('Hafen bei Nacht')
  await expect(column.getByRole('alert')).toContainText(GONE)
  await expect(column.getByText('Zuerst speichern oder verwerfen')).toHaveCount(0)
  await expect(column.getByRole('button', { name: 'Speichern' })).toHaveCount(0)
  await expect(column.getByRole('button', { name: 'Löschen' })).toBeDisabled()
  expect(await violations(page)).toEqual([])

  await column.getByRole('button', { name: 'Änderungen verwerfen' }).click()
  await expect(column.getByRole('textbox', ALT)).toHaveCount(0)
})

for (const removed of [false, true]) {
  test(`a refusal that arrives after the media library was left ${removed ? 'for a deleted file ' : ''}names the file and hands out the typed texts`, async ({
    page,
    context,
    adminApi,
  }) => {
    const name = removed ? 'verlassen-und-geloescht.png' : 'verlassen.png'
    const id = await upload(adminApi, name)
    try {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      const viewer = await openViewer(page, name)
      await viewer.getByRole('textbox', ALT).fill('Hafen bei Nacht')
      await viewer.getByRole('textbox', { name: 'Titel', exact: true }).fill('Nachtaufnahme')
      if (removed) await adminApi.call('POST', '/media/trash', { ids: [id] })
      else await adminApi.write('PATCH', `/media/${id}`, { locale: 'de', alt: 'Hafen im Winter' })
      let answer = (): void => {}
      const held = new Promise<void>((resolve) => {
        answer = resolve
      })
      await page.route(
        (url) => url.pathname === `/api/media/${id}`,
        async (route) => {
          if (route.request().method() === 'PATCH') await held
          await route.continue()
        },
      )
      await viewer.getByRole('button', { name: 'Speichern' }).click()
      await page.evaluate(() => {
        document.querySelector<HTMLAnchorElement>('nav a[href="/admin/pages"]')?.click()
      })
      await page.waitForURL(/\/admin\/pages/)
      answer()

      const toast = page.locator('.ui-toast').filter({ hasText: name })
      await expect(toast).toContainText(
        removed ? 'Die Datei wurde inzwischen gelöscht.' : 'Die Datei wurde inzwischen an anderer Stelle geändert.',
      )
      expect(await violations(page)).toEqual([])
      const copy = toast.getByRole('button', { name: 'Eingabe kopieren' })
      await copy.focus()
      await page.keyboard.press('Enter')
      const done = toast.getByRole('button', { name: 'Kopiert', exact: true })
      await expect(done).toBeFocused()
      expect(await violations(page)).toEqual([])
      await expect(copy).toBeFocused()
      await expect(page.locator('.ui-toast')).toHaveCount(1)
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        'Alternativtext (DE): Hafen bei Nacht\nTitel (DE): Nachtaufnahme',
      )
    } finally {
      await adminApi.raw('DELETE', `/media/${id}`)
    }
  })
}

for (const what of ['name', 'origin'] as const) {
  test(`a new ${what} that could not be saved after the media library was left can be copied`, async ({
    page,
    context,
    adminApi,
  }) => {
    const name = what === 'name' ? 'umbenannt.png' : 'herkunft.png'
    const id = await upload(adminApi, name)
    try {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      const place = what === 'name' ? await select(page, name) : await openViewer(page, name)
      if (what === 'name') await place.getByRole('textbox', { name: 'Dateiname' }).fill('hafen-nachts.png')
      else {
        await place.getByRole('combobox', { name: 'Herkunft' }).click()
        await page.getByRole('option', { name: 'KI-generiert', exact: true }).click()
        await place.getByRole('textbox', { name: 'Werkzeug' }).fill('Bildwerk')
      }
      let fail = (): void => {}
      const held = new Promise<void>((resolve) => {
        fail = resolve
      })
      await page.route(
        (url) => url.pathname.startsWith(`/api/media/${id}`),
        async (route) => {
          if (route.request().method() === 'GET') return route.continue()
          await held
          return route.fulfill({ status: 500, json: { error: 'failed', code: 'INTERNAL', retryable: false } })
        },
      )
      page.on('dialog', (dialog) => {
        void dialog.accept()
      })
      await place.getByRole('button', { name: 'Speichern' }).click()
      await page.evaluate(() => {
        document.querySelector<HTMLAnchorElement>('nav a[href="/admin/pages"]')?.click()
      })
      await page.waitForURL(/\/admin\/pages/)
      fail()

      const toast = page
        .locator('.ui-toast')
        .filter({ hasText: `Ihre Eingaben für „${name}“ konnten nicht gespeichert werden.` })
      await toast.getByRole('button', { name: 'Eingabe kopieren' }).click()
      await expect(toast.getByRole('button', { name: 'Kopiert', exact: true })).toBeVisible()
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        what === 'name' ? 'Dateiname: hafen-nachts.png' : 'Herkunft: KI-generiert\nWerkzeug: Bildwerk',
      )
      await toast.getByRole('button', { name: 'Schließen' }).click()
      await expect(toast).toHaveCount(0)
    } finally {
      await adminApi.raw('DELETE', `/media/${id}`)
    }
  })
}

for (const cause of ['server', 'connection'] as const) {
  test(`a save that fails for the ${cause} after the media library was left names the file and the cause and hands out the typed text`, async ({
    page,
    context,
    adminApi,
  }) => {
    const name = cause === 'server' ? 'serverfehler.png' : 'keine-verbindung.png'
    const id = await upload(adminApi, name)
    try {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      const viewer = await openViewer(page, name)
      await viewer.getByRole('textbox', ALT).fill('Hafen bei Nacht')
      let fail = (): void => {}
      const held = new Promise<void>((resolve) => {
        fail = resolve
      })
      await page.route(
        (url) => url.pathname === `/api/media/${id}`,
        async (route) => {
          if (route.request().method() !== 'PATCH') return route.continue()
          await held
          return cause === 'server'
            ? route.fulfill({
                status: 500,
                json: { error: 'failed', code: 'INTERNAL', retryable: false, runId: '0123456789ab' },
              })
            : route.abort()
        },
      )
      await viewer.getByRole('button', { name: 'Speichern' }).click()
      await page.evaluate(() => {
        document.querySelector<HTMLAnchorElement>('nav a[href="/admin/pages"]')?.click()
      })
      await page.waitForURL(/\/admin\/pages/)
      fail()

      const heading =
        cause === 'server'
          ? `Ihre Texte für „${name}“ konnten nicht gespeichert werden.`
          : `Ob die Texte von „${name}“ gespeichert wurden, ist unbekannt.`
      const toast = page.locator('.ui-toast').filter({ hasText: heading })
      await expect(toast).toContainText(
        cause === 'server' ? 'Im Server ist ein unerwarteter Fehler aufgetreten.' : 'Der Server hat nicht geantwortet.',
      )
      await expect(toast).toContainText(/Fehler.ID/)
      await expect(page.locator('.ui-toast')).toHaveCount(1)
      expect(await violations(page)).toEqual([])
      await toast.getByRole('button', { name: 'Eingabe kopieren' }).focus()
      await page.keyboard.press('Enter')
      await expect(toast.getByRole('button', { name: 'Kopiert', exact: true })).toBeVisible()
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Alternativtext (DE): Hafen bei Nacht')
    } finally {
      await adminApi.raw('DELETE', `/media/${id}`)
    }
  })
}

test('on a phone the question lies over the details of the file and fits the screen', async ({ page, adminApi }) => {
  const name = 'am-telefon.png'
  const id = await upload(adminApi, name)
  try {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/admin/media')
    await page.getByRole('button', { name }).first().click()
    await page.getByRole('button', { name: 'Details', exact: true }).click()
    const details = page.getByRole('dialog', { name })
    await details.getByRole('textbox', ALT).fill('Hafen bei Nacht')
    await adminApi.write('PATCH', `/media/${id}`, { locale: 'de', alt: 'Hafen im Winter' })
    await details.getByRole('button', { name: 'Speichern' }).click()

    const conflict = conflictOf(page)
    await expect(conflict).toBeVisible()
    const box = await conflict.boundingBox()
    expect(box?.x).toBeGreaterThanOrEqual(0)
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390)
    await page.keyboard.press('Escape')
    await expect(conflict).toHaveCount(0)
    await expect(details.getByRole('textbox', ALT)).toHaveValue('Hafen bei Nacht')
    await expect(details.getByRole('alert')).toContainText(NOT_YET)
  } finally {
    await adminApi.raw('DELETE', `/media/${id}`)
  }
})

test('on a phone the message of a merged save stays off the text it was saved with', async ({ page, adminApi }) => {
  const name = 'meldung-am-telefon.png'
  const id = await upload(adminApi, name)
  try {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/admin/media')
    await page.getByRole('button', { name }).first().click()
    await page.getByRole('button', { name: 'Details', exact: true }).click()
    const details = page.getByRole('dialog', { name })
    const alt = details.getByRole('textbox', ALT)
    await alt.fill('Hafen bei Nacht')
    await adminApi.write('PATCH', `/media/${id}`, { locale: 'de', title: 'Hafen am Abend' })
    await details.getByRole('button', { name: 'Speichern' }).click()

    const toast = page.locator('.ui-toast').filter({ hasText: MERGED_TOAST })
    await expect(toast).toBeVisible()
    await expect
      .poll(async () => {
        const [message, text] = [await toast.boundingBox(), await alt.boundingBox()]
        return message !== null && text !== null && message.y >= text.y + text.height
      })
      .toBe(true)
  } finally {
    await adminApi.raw('DELETE', `/media/${id}`)
  }
})
