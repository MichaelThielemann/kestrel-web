import type { Browser, Page } from '@playwright/test'
import { idOf, isRecord, type Api, type Json } from '../../support/api.ts'
import { save, saveButton, submitSave, treeBlock } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test, type CspWatch } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const MERGED_TOAST =
  'Gespeichert. Änderungen, die inzwischen an anderer Stelle gespeichert wurden, sind erhalten geblieben.'

async function secondEditor(browser: Browser, baseURL: string | undefined, csp: CspWatch): Promise<Page> {
  const context = await browser.newContext({
    storageState: ADMIN_STATE,
    ...(baseURL === undefined ? {} : { baseURL }),
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
  })
  csp.context(context)
  return context.newPage()
}

async function openPage(page: Page, id: string): Promise<void> {
  await page.goto(`/admin/pages/${id}?locale=de`)
  await expect(page.getByRole('textbox', { name: 'Titel', exact: true })).toBeVisible()
}

function writableFields(record: Json): Json {
  const fields: Json = {}
  for (const [key, value] of Object.entries(record)) {
    if (!key.startsWith('_') && key !== 'id' && key !== 'createdAt' && key !== 'updatedAt')
      fields[key] = withoutResolvedPaths(value)
  }
  return fields
}

function withoutResolvedPaths(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutResolvedPaths)
  if (!isRecord(value)) return value
  const internal = value.type === 'internal'
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !(internal && (key === 'path' || key === 'broken')))
      .map(([key, entry]) => [key, withoutResolvedPaths(entry)]),
  )
}

test('an edit taken back while the stored version is still being read can be redone, and that version is only offered', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'zurueckgenommen',
      title: 'Ursprünglich',
      status: 'draft',
    }),
  )
  try {
    await openPage(page, id)
    const title = page.getByRole('textbox', { name: 'Titel', exact: true })
    await title.fill('Eigene Fassung')
    await adminApi.write('PATCH', `/pages/${id}`, { locale: 'de', title: 'Fremde Fassung' })

    const record = new RegExp(`/api/admin/pages/${id}\\?`)
    let release = (): void => {}
    const released = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route(record, async (route) => {
      await released
      await route.continue()
    })
    const asked = page.waitForRequest(record)
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await asked
    await title.focus()
    await page.keyboard.press('Control+z')
    await expect(title).toHaveValue('Ursprünglich')
    release()

    await expect(page.getByText('Das Formular zeigt noch die Fassung, die Sie geöffnet haben.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Gespeicherte Fassung laden' })).toBeVisible()
    await expect(title).toHaveValue('Ursprünglich')
    await title.focus()
    await page.keyboard.press('Control+Shift+z')
    await expect(title).toHaveValue('Eigene Fassung')
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('a stored version that cannot be loaded is still offered, with the cause and what to do', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'laden-scheitert',
      title: 'Ursprünglich',
      status: 'draft',
    }),
  )
  try {
    await openPage(page, id)
    const title = page.getByRole('textbox', { name: 'Titel', exact: true })
    await title.fill('Eigene Fassung')
    await adminApi.write('PATCH', `/pages/${id}`, { locale: 'de', title: 'Fremde Fassung' })
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    const load = page.getByRole('button', { name: 'Gespeicherte Fassung laden' })
    await expect(load).toBeVisible()

    const record = new RegExp(`/api/admin/pages/${id}\\?`)
    await page.route(record, (route) => route.abort())
    await load.click()
    await page.getByRole('button', { name: 'Änderungen verwerfen' }).click()

    const banner = page.locator('.stored-change')
    await expect(banner).toContainText(
      'Die gespeicherte Fassung konnte nicht geladen werden. Das Formular ist unverändert.',
    )
    await expect(banner).toContainText('Lösung:')
    await expect(title).toHaveValue('Eigene Fassung')

    await page.unroute(record)
    await load.click()
    await page.getByRole('button', { name: 'Änderungen verwerfen' }).click()
    await expect(title).toHaveValue('Fremde Fassung')
    await expect(banner).toBeHidden()
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('asking for the stored version of a page deleted meanwhile says so and offers to create it again', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'inzwischen-geloescht',
      title: 'Ursprünglich',
      status: 'draft',
    }),
  )
  await openPage(page, id)
  const title = page.getByRole('textbox', { name: 'Titel', exact: true })
  await title.fill('Eigene Fassung')
  await adminApi.write('PATCH', `/pages/${id}`, { locale: 'de', title: 'Fremde Fassung' })
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  const load = page.getByRole('button', { name: 'Gespeicherte Fassung laden' })
  await expect(load).toBeVisible()
  await adminApi.raw('DELETE', `/pages/${id}`)

  await load.click()
  await page.getByRole('button', { name: 'Änderungen verwerfen' }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Eintrag gelöscht')
  await expect(dialog.getByRole('button', { name: 'Neu anlegen' })).toBeVisible()
  await expect(page.locator('.stored-change')).toBeHidden()
})

test('two editors changing different fields of one page both keep their change, without a question', async ({
  page,
  browser,
  baseURL,
  csp,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'zwei-fenster',
      title: 'Ausgangstitel',
      status: 'draft',
    }),
  )
  const other = await secondEditor(browser, baseURL, csp)
  try {
    await openPage(page, id)
    await openPage(other, id)

    await other.getByRole('textbox', { name: 'Adresse', exact: true }).fill('zwei-fenster-b')
    await save(other)

    await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('Titel aus Fenster A')
    const first = await submitSave(page)
    expect(first.status()).toBe(409)
    await expect(page.getByRole('region', { name: 'Benachrichtigungen' }).getByText(MERGED_TOAST)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Gespeichert', exact: true })).toBeDisabled()
    await expect(page.getByRole('dialog')).toHaveCount(0)

    const stored = await adminApi.call('GET', `/admin/pages/${id}?locale=de`)
    expect(stored.title).toBe('Titel aus Fenster A')
    expect(stored.slug).toBe('zwei-fenster-b')
    await expect(page.getByRole('textbox', { name: 'Adresse', exact: true })).toHaveValue('zwei-fenster-b')
  } finally {
    await other.context().close()
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('two editors changing the same field get asked which version to keep, and nothing is overwritten before the choice', async ({
  page,
  browser,
  baseURL,
  csp,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'gleiches-feld',
      title: 'Ausgangstitel',
      status: 'draft',
    }),
  )
  const other = await secondEditor(browser, baseURL, csp)
  try {
    await openPage(page, id)
    await openPage(other, id)

    await other.getByRole('textbox', { name: 'Titel', exact: true }).fill('Titel aus Fenster B')
    await save(other)

    await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('Titel aus Fenster A')
    expect((await submitSave(page)).status()).toBe(409)
    const dialog = page.getByRole('dialog', { name: 'Inzwischen geändert' })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('Titel aus Fenster B')
    await expect(dialog).toContainText('Titel aus Fenster A')
    expect((await adminApi.call('GET', `/admin/pages/${id}?locale=de`)).title).toBe('Titel aus Fenster B')

    const apply = dialog.getByRole('button', { name: 'Übernehmen und speichern' })
    await expect(apply).toBeDisabled()
    await dialog.getByRole('group', { name: 'Fassung für Titel' }).getByRole('button', { name: 'Ihre Fassung' }).click()
    const written = page.waitForResponse(
      (response) => response.request().method() === 'PATCH' && new URL(response.url()).pathname === `/api/pages/${id}`,
    )
    await apply.click()
    expect((await written).status()).toBe(200)
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Gespeichert', exact: true })).toBeDisabled()
    expect((await adminApi.call('GET', `/admin/pages/${id}?locale=de`)).title).toBe('Titel aus Fenster A')
  } finally {
    await other.context().close()
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('a page deleted while it was edited keeps the form, offers no delete or publish, and saving creates it again', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'geloescht-beim-bearbeiten',
      title: 'Ausgangstitel',
      status: 'draft',
    }),
  )
  let recreated: string | null = null
  try {
    await openPage(page, id)
    await adminApi.call('DELETE', `/pages/${id}`)

    await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('Gerettete Fassung')
    expect((await submitSave(page)).status()).toBe(404)
    const dialog = page.getByRole('dialog', { name: 'Eintrag gelöscht' })
    await expect(dialog).toBeVisible()

    await dialog.getByRole('button', { name: 'Weiter bearbeiten' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('textbox', { name: 'Titel', exact: true })).toHaveValue('Gerettete Fassung')

    await page.setViewportSize({ width: 1100, height: 900 })
    await expect(page.locator('.record-actions').getByRole('button', { name: 'Löschen' })).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Veröffentlichen' })).toBeDisabled()
    const created = page.waitForResponse(
      (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/pages',
    )
    await page.getByRole('button', { name: 'Neu anlegen' }).click()
    const answer = await created
    expect(answer.status()).toBeLessThan(300)
    const body: unknown = await answer.json()
    if (!isRecord(body)) throw new Error('expected the created page')
    recreated = idOf(body)
    await expect(page).toHaveURL(new RegExp(`/admin/pages/${recreated}`))
    expect((await adminApi.call('GET', `/admin/pages/${recreated}?locale=de`)).title).toBe('Gerettete Fassung')
  } finally {
    if (recreated !== null) await adminApi.raw('DELETE', `/pages/${recreated}`)
  }
})

const prose = (id: string, html: string): Json => ({ id, type: 'prose', props: { body: html } })

async function storedBody(adminApi: Api, id: string): Promise<string> {
  return JSON.stringify((await adminApi.call('GET', `/admin/pages/${id}?locale=de`)).body)
}

async function appendToBlock(page: Page, index: number, text: string): Promise<void> {
  await treeBlock(page, 'Fließtext').nth(index).click()
  await page.getByRole('textbox', { name: 'Text' }).click()
  await page.keyboard.press('End')
  await page.keyboard.type(text)
}

test('after the conflict dialog closes, focus is back where the save came from', async ({
  page,
  browser,
  baseURL,
  csp,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'fokus-zurueck',
      title: 'Ausgangstitel',
      status: 'draft',
    }),
  )
  const other = await secondEditor(browser, baseURL, csp)
  try {
    await openPage(page, id)
    await openPage(other, id)
    await other.getByRole('textbox', { name: 'Titel', exact: true }).fill('Titel aus Fenster B')
    await save(other)

    const title = page.getByRole('textbox', { name: 'Titel', exact: true })
    const saving = page.getByRole('button', { name: 'Speichern' })
    const dialog = page.getByRole('dialog', { name: 'Inzwischen geändert' })
    const keep = dialog.getByRole('button', { name: 'Weiter bearbeiten' })

    await title.fill('Titel aus Fenster A')
    await title.press('Enter')
    await keep.click()
    await expect(dialog).toHaveCount(0)
    await expect(title).toBeFocused()

    await saving.click()
    await keep.click()
    await expect(dialog).toHaveCount(0)
    await expect(saving).toBeFocused()

    await saving.click()
    await dialog.getByRole('group', { name: 'Fassung für Titel' }).getByRole('button', { name: 'Ihre Fassung' }).click()
    await page.route(
      (url) => url.pathname === `/api/pages/${id}`,
      (route) =>
        route.request().method() === 'PATCH'
          ? route.fulfill({ status: 500, json: { error: 'failed', code: 'INTERNAL' } })
          : route.continue(),
    )
    await dialog.getByRole('button', { name: 'Übernehmen und speichern' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(saving).toBeFocused()
  } finally {
    await other.context().close()
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

async function loseAnswersOfSaving(page: Page, id: string): Promise<() => Promise<void>> {
  const written = (url: URL): boolean => url.pathname === `/api/pages/${id}`
  await page.route(written, async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue()
    await route.fetch()
    await route.abort()
  })
  return () => page.unroute(written)
}

test('saving again after an answer that was lost goes through without a conflict with the own first save', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'antwort-verloren',
      title: 'Ausgangstitel',
      status: 'draft',
      body: [prose('b1', '<p>Erster Absatz.</p>')],
    }),
  )
  try {
    await openPage(page, id)
    await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('  Neuer Titel  ')
    await appendToBlock(page, 0, ' Von A.')
    const answered = await loseAnswersOfSaving(page, id)
    await saveButton(page).click()
    await expect(page.getByRole('main')).toContainText('Ob die Änderung gespeichert wurde, ist unbekannt.')
    expect(await storedBody(adminApi, id)).toContain('Von A.')
    await answered()

    await saveButton(page).click()
    await expect(saveButton(page)).toHaveText('Gespeichert')
    await expect(saveButton(page)).toBeDisabled()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('body')).not.toContainText('an anderer Stelle')
    expect(await storedBody(adminApi, id)).toContain('Erster Absatz. Von A.')

    const lost = await loseAnswersOfSaving(page, id)
    await page.getByRole('button', { name: 'Veröffentlichen' }).click()
    await expect(page.getByRole('main')).toContainText('Ob der Eintrag veröffentlicht wurde, ist unbekannt.')
    await lost()
    await page.getByRole('button', { name: 'Veröffentlichen' }).click()
    await expect.poll(async () => (await adminApi.call('GET', `/admin/pages/${id}?locale=de`)).status).toBe('published')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('two editors changing different blocks of one page both keep their change, without a question', async ({
  page,
  browser,
  baseURL,
  csp,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'bloecke-verschieden',
      title: 'Ausgangstitel',
      status: 'draft',
      body: [prose('b1', '<p>Erster Absatz.</p>'), prose('b2', '<p>Zweiter Absatz.</p>')],
    }),
  )
  const other = await secondEditor(browser, baseURL, csp)
  try {
    await openPage(page, id)
    await openPage(other, id)

    await appendToBlock(other, 1, ' Von B.')
    await save(other)

    await appendToBlock(page, 0, ' Von A.')
    expect((await submitSave(page)).status()).toBe(409)
    await expect(page.getByRole('region', { name: 'Benachrichtigungen' }).getByText(MERGED_TOAST)).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Gespeichert', exact: true })).toBeDisabled()

    const body = await storedBody(adminApi, id)
    expect(body).toContain('Erster Absatz. Von A.')
    expect(body).toContain('Zweiter Absatz. Von B.')
  } finally {
    await other.context().close()
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('two editors changing the same block get asked which version of the whole block to keep, and the other blocks merge', async ({
  page,
  browser,
  baseURL,
  csp,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'bloecke-gleich',
      title: 'Ausgangstitel',
      status: 'draft',
      body: [prose('b1', '<p>Erster Absatz.</p>'), prose('b2', '<p>Zweiter Absatz.</p>')],
    }),
  )
  const other = await secondEditor(browser, baseURL, csp)
  try {
    await openPage(page, id)
    await openPage(other, id)

    await appendToBlock(other, 0, ' Von B.')
    await save(other)

    await appendToBlock(page, 0, ' Von A.')
    await appendToBlock(page, 1, ' Auch von A.')
    expect((await submitSave(page)).status()).toBe(409)
    const dialog = page.getByRole('dialog', { name: 'Inzwischen geändert' })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('Erster Absatz. Von B.')
    await expect(dialog).toContainText('Erster Absatz. Von A.')
    await expect(dialog).not.toContainText('Zweiter Absatz')
    expect(await storedBody(adminApi, id)).not.toContain('Von A.')

    const apply = dialog.getByRole('button', { name: 'Übernehmen und speichern' })
    await expect(apply).toBeDisabled()
    await dialog
      .getByRole('group', { name: /^Fassung für Fließtext – Erster Absatz\. Von A\. \(Position 1\)$/ })
      .getByRole('button', { name: 'Ihre Fassung' })
      .click()
    const written = page.waitForResponse(
      (response) => response.request().method() === 'PATCH' && new URL(response.url()).pathname === `/api/pages/${id}`,
    )
    await apply.click()
    expect((await written).status()).toBe(200)
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Gespeichert', exact: true })).toBeDisabled()

    const body = await storedBody(adminApi, id)
    expect(body).toContain('Erster Absatz. Von A.')
    expect(body).not.toContain('Von B.')
    expect(body).toContain('Zweiter Absatz. Auch von A.')
  } finally {
    await other.context().close()
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('a block edited here and deleted elsewhere stays, marked in the dialog, and is saved', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'block-geloescht',
      title: 'Ausgangstitel',
      status: 'draft',
      body: [prose('b1', '<p>Erster Absatz.</p>'), prose('b2', '<p>Zweiter Absatz.</p>')],
    }),
  )
  try {
    await openPage(page, id)
    await adminApi.write('PATCH', `/pages/${id}`, { locale: 'de', body: [prose('b1', '<p>Erster Absatz.</p>')] })

    await appendToBlock(page, 1, ' Bearbeitet.')
    expect((await submitSave(page)).status()).toBe(409)
    const dialog = page.getByRole('dialog', { name: 'Inzwischen geändert' })
    await expect(dialog).toContainText('Erhaltene Blöcke')
    await expect(dialog).toContainText(
      'In der gespeicherten Fassung gelöscht und von Ihnen bearbeitet oder verschoben; Ihre Fassung bleibt.',
    )
    expect(await storedBody(adminApi, id)).not.toContain('Zweiter Absatz')

    const written = page.waitForResponse(
      (response) => response.request().method() === 'PATCH' && new URL(response.url()).pathname === `/api/pages/${id}`,
    )
    await dialog.getByRole('button', { name: 'Übernehmen und speichern' }).click()
    expect((await written).status()).toBe(200)
    await expect(dialog).toHaveCount(0)
    expect(await storedBody(adminApi, id)).toContain('Zweiter Absatz. Bearbeitet.')
    await expect(treeBlock(page, 'Fließtext').nth(1)).toContainText('Bleibt')
    await expect(treeBlock(page, 'Fließtext').nth(0)).not.toContainText('Bleibt')
    await treeBlock(page, 'Fließtext').nth(1).click()
    await expect(page.locator('.editor3__kept')).toContainText('Beim letzten Speichern nach einem Konflikt erhalten')
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

async function reorderedOnBothSides(page: Page, adminApi: Api, slug: string): Promise<string> {
  const blocks = [
    prose('b1', '<p>Erster Absatz.</p>'),
    prose('b2', '<p>Zweiter Absatz.</p>'),
    prose('b3', '<p>Dritter Absatz.</p>'),
  ]
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug,
      title: 'Ausgangstitel',
      status: 'draft',
      body: blocks,
    }),
  )
  await openPage(page, id)
  await adminApi.write('PATCH', `/pages/${id}`, { locale: 'de', body: [blocks[2]!, blocks[0]!, blocks[1]!] })
  await treeBlock(page, 'Fließtext').first().hover()
  await page
    .getByRole('button', { name: /^Mehr Aktionen für / })
    .first()
    .click()
  await page.getByRole('menuitem', { name: 'Nach unten' }).click()
  await expect(treeBlock(page, 'Fließtext').first()).toContainText('Zweiter Absatz.')
  return id
}

test('blocks moved differently by both editors are not merged: nothing is saved until the saved version is loaded into form and preview', async ({
  page,
  adminApi,
}) => {
  const id = await reorderedOnBothSides(page, adminApi, 'bloecke-beidseitig')
  try {
    expect((await submitSave(page)).status()).toBe(409)
    const dialog = page.getByRole('dialog', { name: 'Blöcke inzwischen geändert' })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('an derselben Stelle verschoben oder eingefügt')
    expect(await storedBody(adminApi, id)).toMatch(/Dritter.*Erster.*Zweiter/)

    await dialog.getByRole('button', { name: 'Gespeicherte Fassung laden' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(treeBlock(page, 'Fließtext').first()).toContainText('Dritter Absatz.')
    await expect(page.getByText('Lokale Sicherung gefunden')).toBeVisible()
    const preview = page.getByRole('region', { name: 'Live-Vorschau' }).locator('iframe').contentFrame()
    await expect(preview.getByText('Dritter Absatz.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Gespeichert', exact: true })).toBeDisabled()
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test("blocks moved differently by both editors can be saved in the editor's own version after a confirmation that names what it replaces", async ({
  page,
  adminApi,
}) => {
  const id = await reorderedOnBothSides(page, adminApi, 'bloecke-eigene')
  try {
    expect((await submitSave(page)).status()).toBe(409)
    const dialog = page.getByRole('dialog', { name: 'Blöcke inzwischen geändert' })
    expect(Math.round((await dialog.boundingBox())?.width ?? 0)).toBe(512)
    await dialog.getByRole('button', { name: 'Ihre Fassung speichern' }).click()
    await expect(dialog).toContainText('Ihre Fassung ersetzt die gespeicherte Fassung von: Blöcke.')
    expect(Math.round((await dialog.boundingBox())?.width ?? 0)).toBe(512)
    await expect(dialog).toContainText('bleibt unter „Versionen“')
    const written = page.waitForResponse(
      (response) => response.request().method() === 'PATCH' && new URL(response.url()).pathname === `/api/pages/${id}`,
    )
    await dialog.getByRole('button', { name: 'Ihre Fassung speichern' }).click()
    expect((await written).status()).toBe(200)
    await expect(dialog).toHaveCount(0)
    expect(await storedBody(adminApi, id)).toMatch(/Zweiter.*Erster.*Dritter/)
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('two editors of the settings changing different fields both keep their change, though a save replaces the whole language', async ({
  page,
  browser,
  baseURL,
  csp,
  adminApi,
}) => {
  const before = writableFields(await adminApi.call('GET', '/settings?locale=de'))
  const other = await secondEditor(browser, baseURL, csp)
  try {
    for (const editor of [page, other]) {
      await editor.goto('/admin/system?tab=settings&locale=de')
      await expect(editor.getByRole('textbox', { name: 'Website-Titel', exact: true })).toBeVisible()
    }

    await other.getByRole('textbox', { name: 'Website-Beschreibung', exact: true }).fill('Beschreibung aus Fenster B')
    await save(other)

    await page.getByRole('textbox', { name: 'Website-Titel', exact: true }).fill('Titel aus Fenster A')
    expect((await submitSave(page)).status()).toBe(409)
    await expect(page.getByRole('region', { name: 'Benachrichtigungen' }).getByText(MERGED_TOAST)).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)

    const stored = await adminApi.call('GET', '/settings?locale=de')
    expect(stored.title).toBe('Titel aus Fenster A')
    expect(stored.description).toBe('Beschreibung aus Fenster B')
  } finally {
    await other.context().close()
    await adminApi.write('PUT', '/settings', { locale: 'de', ...before })
  }
})

test('the settings keep their save button in the System bar after switching to another tab and back', async ({
  page,
  adminApi,
}) => {
  const before = writableFields(await adminApi.call('GET', '/settings?locale=de'))
  try {
    await page.goto('/admin/system?tab=settings&locale=de')
    const description = page.getByRole('textbox', { name: 'Website-Beschreibung', exact: true })
    await expect(description).toBeVisible()
    const tabs = page.getByRole('tablist', { name: 'System-Bereiche' })
    await tabs.getByRole('tab', { name: 'Weiterleitungen' }).click()
    await expect(description).toHaveCount(0)
    await tabs.getByRole('tab', { name: 'Einstellungen' }).click()
    await expect(description).toBeVisible()

    await description.fill('Beschreibung nach dem Tabwechsel')
    await expect(page.locator('header.admin-bar').getByRole('button', { name: 'Speichern' })).toBeEnabled()
    await save(page)
    expect((await adminApi.call('GET', '/settings?locale=de')).description).toBe('Beschreibung nach dem Tabwechsel')
  } finally {
    await adminApi.write('PUT', '/settings', { locale: 'de', ...before })
  }
})

test('an older version stands before the publication state on a wide screen and after it below', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'aeltere-fassung',
      title: 'Ursprünglich',
      status: 'published',
    }),
  )
  try {
    await openPage(page, id)
    await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('Eigene Fassung')
    await adminApi.write('PATCH', `/pages/${id}`, { locale: 'de', title: 'Fremde Fassung' })
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    const behind = page.locator('.record-actions .editor-status-behind')
    const state = page.locator('.record-actions .editor-status-pill')
    await expect(behind).toBeVisible()
    for (const [width, first] of [
      [1440, true],
      [1100, true],
      [800, false],
    ] as const) {
      await page.setViewportSize({ width, height: 900 })
      await expect
        .poll(
          async () => ((await behind.boundingBox())?.x ?? 0) < ((await state.boundingBox())?.x ?? 0),
          `at ${String(width)} px`,
        )
        .toBe(first)
    }
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})
