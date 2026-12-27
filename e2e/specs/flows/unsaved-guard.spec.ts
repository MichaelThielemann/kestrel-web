import type { Page } from '@playwright/test'
import { idOf } from '../../support/api.ts'
import { saveButton, treeBlock } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { gradientPng } from '../../support/png.ts'

test.use({ storageState: ADMIN_STATE })

const question = (page: Page) => page.getByRole('dialog', { name: /^Änderungen an „.+“ verwerfen\?$/ })
const keep = (page: Page) => question(page).getByRole('button', { name: 'Weiter bearbeiten' })
const discard = (page: Page) => question(page).getByRole('button', { name: 'Änderungen verwerfen' })

function browserQuestions(page: Page): string[] {
  const asked: string[] = []
  page.on('dialog', (dialog) => {
    asked.push(dialog.message())
    void dialog.dismiss()
  })
  return asked
}

test('leaving the editor with an unsaved change asks first: declining keeps the change, confirming drops it and stores nothing', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'ungesichert',
      title: 'Gesicherter Titel',
      status: 'draft',
    }),
  )
  try {
    const asked = browserQuestions(page)
    await page.goto(`/admin/pages/${id}?locale=de`)
    const title = page.getByRole('textbox', { name: 'Titel', exact: true })
    await expect(title).toHaveValue('Gesicherter Titel')
    const cancel = page.getByRole('button', { name: 'Abbrechen' })
    await expect(cancel).toBeEnabled()

    await cancel.click()
    await expect(page).toHaveURL(/\/admin\/pages(\?|$)/)

    await page.goto(`/admin/pages/${id}?locale=de`)
    await title.fill('Ungesicherter Titel')
    await expect(page.getByRole('button', { name: 'Speichern' })).toBeEnabled()

    await cancel.click()
    await expect(question(page)).toContainText('Was seit dem letzten Speichern geändert wurde, geht verloren.')
    await expect(question(page)).toHaveAccessibleName('Änderungen an „Ungesicherter Titel“ verwerfen?')
    await expect(keep(page)).toBeFocused()
    const look = await question(page).evaluate((dialog) => {
      const text = dialog.querySelector('.ui-dialog__desc')
      const actions = dialog.querySelector('.ui-dialog__footer')
      const title = dialog.querySelector('.ui-dialog__title')
      if (!text || !actions || !title) return null
      return {
        gap: Math.round(actions.getBoundingClientRect().top - text.getBoundingClientRect().bottom),
        sameColour: getComputedStyle(text).color === getComputedStyle(dialog).color,
        hyphens: getComputedStyle(title).hyphens,
      }
    })
    expect(look).toEqual({ gap: 10, sameColour: true, hyphens: 'auto' })
    await keep(page).click()
    await expect(question(page)).toBeHidden()
    await expect(page).toHaveURL(new RegExp(`/admin/pages/${id}`))
    await expect(title).toHaveValue('Ungesicherter Titel')
    await expect(cancel).toBeFocused()

    await cancel.click()
    await page.keyboard.press('Escape')
    await expect(question(page)).toBeHidden()
    await expect(title).toHaveValue('Ungesicherter Titel')
    await expect(page.getByRole('button', { name: 'Speichern' })).toBeEnabled()

    await page.getByRole('link', { name: 'Seiten', exact: true }).first().click()
    await discard(page).click()
    await expect(page).toHaveURL(/\/admin\/pages(\?|$)/)
    await expect(question(page)).toBeHidden()

    expect(asked).toEqual([])
    expect((await adminApi.call('GET', `/admin/pages/${id}?locale=de`)).title).toBe('Gesicherter Titel')
    await page.goto(`/admin/pages/${id}?locale=de`)
    await expect(title).toHaveValue('Gesicherter Titel')
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('a title over several lines on a phone splits only very long words, with a hyphen, and keeps the close button at its first line', async ({
  page,
  adminApi,
}) => {
  const name = 'Änderungen am Nachbarschaftsbeteiligungsverfahren'
  const id = idOf(
    await adminApi.call('POST', '/pages', { locale: 'de', slug: 'langer-name', title: 'Kurz', status: 'draft' }),
  )
  try {
    await page.goto(`/admin/pages/${id}?locale=de`)
    await page.getByRole('textbox', { name: 'Titel', exact: true }).fill(name)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByRole('button', { name: 'Abbrechen' }).click()
    await expect(question(page)).toHaveAccessibleName(`Änderungen an „${name}“ verwerfen?`)
    await expect(page.locator('html')).toHaveAttribute('lang', 'de')
    const title = await question(page).evaluate((dialog) => {
      const heading = dialog.querySelector<HTMLElement>('.ui-dialog__title')
      const close = dialog.querySelector('.ui-dialog__close')
      const text = [...(heading?.childNodes ?? [])].find(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
      )
      if (!heading || !close || !text) return null
      const linesOf = (word: string) => {
        const range = document.createRange()
        const from = text.textContent?.indexOf(word) ?? 0
        range.setStart(text, from)
        range.setEnd(text, from + word.length)
        return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size
      }
      const first = document.createRange()
      first.setStart(text, 0)
      first.setEnd(text, 1)
      const line = first.getBoundingClientRect()
      const button = close.getBoundingClientRect()
      return {
        severalLines: heading.getBoundingClientRect().height > 2 * line.height,
        shortWordLines: linesOf('Änderungen'),
        longWordSplit: linesOf('Nachbarschaftsbeteiligungsverfahren') > 1,
        closeOffFirstLine: Math.abs(Math.round(button.top + button.height / 2 - (line.top + line.height / 2))),
        fits: heading.scrollWidth <= heading.clientWidth,
      }
    })
    expect(title).toEqual({
      severalLines: true,
      shortWordLines: 1,
      longWordSplit: true,
      closeOffFirstLine: expect.any(Number),
      fits: true,
    })
    expect(title?.closeOffFirstLine).toBeLessThanOrEqual(2)
    await discard(page).click()
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('the crop editor asks when it is closed with a changed crop, however it is closed', async ({ page, adminApi }) => {
  const id = idOf(await adminApi.upload('guard-crop.png', gradientPng(900, 700, [30, 90, 200], [240, 240, 240])))
  try {
    await page.goto('/admin/media')
    await page.getByRole('button', { name: /^guard-crop\.png/ }).dblclick()
    await page.getByRole('dialog', { name: 'guard-crop.png' }).getByRole('button', { name: 'Zuschneiden' }).click()
    const editor = page.getByRole('dialog', { name: 'Ausschnitt: guard-crop.png' })
    await editor.getByRole('tab', { name: /^1:1/ }).click()
    const crop = editor.locator('[data-test="crop-ratio"]')
    await crop.getByRole('group', { name: 'Ausschnitt für 1:1' }).focus()
    await page.keyboard.press('+')
    await expect(crop.locator('[data-test="crop-state"]')).toHaveText('Manuell')

    const asked = page.getByRole('dialog', { name: 'Änderungen am Ausschnitt verwerfen?' })
    for (const close of [
      () => page.keyboard.press('Escape'),
      () => editor.locator('.ui-dialog__close').click(),
      () => editor.getByRole('button', { name: 'Abbrechen' }).click(),
    ]) {
      await close()
      await asked.getByRole('button', { name: 'Weiter zuschneiden' }).click()
      await expect(asked).toBeHidden()
      await expect(crop.locator('[data-test="crop-state"]')).toHaveText('Manuell')
    }
  } finally {
    await adminApi.raw('DELETE', `/media/${id}`)
  }
})

test("the browser's back button asks once, however often it is pressed, and keeps input, focus, address and history", async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', { locale: 'de', slug: 'zurueck', title: 'Zurück-Probe', status: 'draft' }),
  )
  try {
    const asked = browserQuestions(page)
    await page.goto('/admin')
    await page.getByRole('link', { name: 'Seiten', exact: true }).first().click()
    await page.getByRole('link', { name: 'Zurück-Probe' }).first().click()
    const editor = new RegExp(`/admin/pages/${id}`)
    const list = /\/admin\/pages(\?|$)/
    await expect(page).toHaveURL(editor)
    const title = page.getByRole('textbox', { name: 'Titel', exact: true })
    await title.fill('Noch nicht gespeichert')

    await page.goBack()
    await expect(question(page)).toBeVisible()
    await expect(page).toHaveURL(editor)
    await page.goBack()
    await expect(page).toHaveURL(editor)
    await expect(page.getByRole('dialog')).toHaveCount(1)

    await keep(page).click()
    await expect(question(page)).toBeHidden()
    await expect(page).toHaveURL(editor)
    await expect(title).toHaveValue('Noch nicht gespeichert')
    await expect(title).toBeFocused()

    await page.goBack()
    await discard(page).click()
    await expect(page).toHaveURL(list)
    await expect(page.getByRole('heading', { level: 1, name: 'Seiten' })).toBeVisible()
    await page.goForward()
    await expect(page).toHaveURL(editor)
    await expect(title).toHaveValue('Zurück-Probe')
    await page.goBack()
    await expect(page).toHaveURL(list)
    expect(asked).toEqual([])
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('the forward button pressed before the list is there stays at the record, with its input and without a question', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'vorwaerts',
      title: 'Vorwärts-Probe',
      status: 'draft',
    }),
  )
  try {
    await page.goto('/admin')
    await page.getByRole('link', { name: 'Seiten', exact: true }).first().click()
    await page.getByRole('link', { name: 'Vorwärts-Probe' }).first().click()
    const editor = new RegExp(`/admin/pages/${id}`)
    await expect(page).toHaveURL(editor)
    const title = page.getByRole('textbox', { name: 'Titel', exact: true })
    await title.fill('Noch nicht gespeichert')
    await page.goBack()
    await expect(question(page)).toBeVisible()

    const returned = page.evaluate(
      (id) =>
        new Promise<void>((resolve) => {
          window.addEventListener('popstate', () => {
            if (location.pathname.includes(id)) resolve()
            else history.forward()
          })
        }),
      id,
    )
    await discard(page).click()
    await returned

    await expect(title).toHaveValue('Noch nicht gespeichert')
    await expect(question(page)).toBeHidden()
    await expect(page).toHaveURL(editor)

    await page.getByRole('link', { name: 'Seiten', exact: true }).first().click()
    await expect(question(page)).toBeVisible()
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('duplicating a changed record asks first, and declining creates nothing', async ({ page, adminApi }) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', { locale: 'de', slug: 'vorlage', title: 'Vorlage', status: 'draft' }),
  )
  try {
    let created = 0
    page.on('request', (request) => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/pages') created += 1
    })
    await page.goto(`/admin/pages/${id}?locale=de`)
    const title = page.getByRole('textbox', { name: 'Titel', exact: true })
    await title.fill('Vorlage, geändert')

    const duplicate = page.locator('.record-actions').getByRole('button', { name: 'Duplizieren' })
    await duplicate.click()
    const asked = page.getByRole('dialog', { name: 'Ohne die ungespeicherten Änderungen duplizieren?' })
    await asked.getByRole('button', { name: 'Weiter bearbeiten' }).click()

    await expect(asked).toBeHidden()
    await expect(page).toHaveURL(new RegExp(`/admin/pages/${id}`))
    await expect(title).toHaveValue('Vorlage, geändert')
    await expect(duplicate).toBeFocused()
    expect(created).toBe(0)
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('a saved change leaves the editor without a question', async ({ page, adminApi }) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', { locale: 'de', slug: 'gesichert', title: 'Alter Titel', status: 'draft' }),
  )
  try {
    const asked = browserQuestions(page)
    await page.goto(`/admin/pages/${id}?locale=de`)
    await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('Neuer Titel')
    const written = page.waitForResponse(
      (response) =>
        response.request().method() === 'PATCH' &&
        response.ok() &&
        new URL(response.url()).pathname === `/api/pages/${id}`,
    )
    await page.getByRole('button', { name: 'Speichern' }).click()
    await written
    await expect(page.getByRole('button', { name: 'Gespeichert', exact: true })).toBeDisabled()
    await page.getByRole('button', { name: 'Abbrechen' }).click()
    await expect(page).toHaveURL(/\/admin\/pages(\?|$)/)
    await expect(question(page)).toHaveCount(0)
    expect(asked).toEqual([])
    expect((await adminApi.call('GET', `/admin/pages/${id}?locale=de`)).title).toBe('Neuer Titel')
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('input that is no value yet outlives the choice of another block: it counts as unsaved, leaving asks, and saving goes back to it', async ({
  page,
  adminApi,
}) => {
  const day = (id: string, heading: string) => ({
    id,
    type: 'event',
    props: { heading, period: { from: Date.UTC(2026, 6, 1, 17, 0), to: Date.UTC(2026, 6, 1, 22, 0) } },
  })
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'halbe-eingabe',
      title: 'Halbe Eingabe',
      status: 'draft',
      body: [day('e1', 'Erster Tag'), day('e2', 'Zweiter Tag')],
    }),
  )
  try {
    await page.goto(`/admin/pages/${id}?locale=de`)
    const doors = page.getByRole('textbox', { name: 'Einlass' })
    await treeBlock(page, 'Termin Zweiter Tag').click()
    await doors.fill('25:99')
    await doors.blur()

    await treeBlock(page, 'Termin Erster Tag').click()
    await expect(doors).toHaveValue('')
    await expect(saveButton(page)).toHaveText('Speichern')
    await page.getByRole('button', { name: 'Abbrechen' }).click()
    await keep(page).click()
    await expect(question(page)).toBeHidden()

    await saveButton(page).click()
    await expect(treeBlock(page, 'Termin Zweiter Tag', { pressed: true })).toBeVisible()
    await expect(doors).toHaveValue('25:99')
    await expect(doors).toHaveAttribute('aria-invalid', 'true')

    await doors.fill('18:00')
    await doors.blur()
    const written = page.waitForResponse(
      (response) =>
        response.request().method() === 'PATCH' &&
        response.ok() &&
        new URL(response.url()).pathname === `/api/pages/${id}`,
    )
    await saveButton(page).click()
    await written
    await expect(saveButton(page)).toHaveText('Gespeichert')
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('creating a page while a picture is still uploading asks before anything is written, and creates exactly one', async ({
  page,
  adminApi,
}) => {
  let writes = 0
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/pages') writes += 1
  })
  await page.route('**/api/media', (route) => (route.request().method() === 'POST' ? undefined : route.continue()))
  await page.goto('/admin/pages/new?locale=de')
  await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('Bild im Anflug')
  await page
    .locator('[data-test="media-dropzone"] input[type="file"]')
    .first()
    .setInputFiles({
      name: 'anflug.png',
      mimeType: 'image/png',
      buffer: gradientPng(80, 40, [200, 60, 60], [250, 250, 250]),
    })
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /hochladen$/i })
    .click()

  const asked = page.getByRole('dialog', { name: 'Hochladen abbrechen und Seite verlassen?' })
  await saveButton(page).click()
  await asked.getByRole('button', { name: 'Weiter hochladen' }).click()
  await expect(asked).toBeHidden()
  await expect(page).toHaveURL(/\/admin\/pages\/new/)
  expect(writes).toBe(0)

  await saveButton(page).click()
  await asked.getByRole('button', { name: 'Seite verlassen' }).click()
  await expect(page).not.toHaveURL(/\/new/)
  await expect(asked).toBeHidden()
  expect(writes).toBe(1)
  await adminApi.raw('DELETE', `/pages/${new URL(page.url()).pathname.split('/').at(-1) ?? ''}`)
})
