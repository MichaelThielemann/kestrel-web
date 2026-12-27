import type { Locator, Page } from '@playwright/test'
import { idOf, isRecord } from '../../support/api.ts'
import { violations } from '../../support/axe.ts'
import { saveButton } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { blankPng } from '../../support/png.ts'

test.use({ storageState: ADMIN_STATE })

const GONE = '3f0c1d52-7a64-4b0e-9d1e-5b8a2c6f4e10'

const VALIDATION = { code: 'VALIDATION', retryable: false }

async function openHolding(page: Page, person: string, held: Record<string, string>, answer: object): Promise<void> {
  await page.route(
    (url) => new RegExp(`^/api/(admin/)?team/${person}$`).test(url.pathname),
    async (route) => {
      if (route.request().method() !== 'GET') return route.fulfill({ status: 400, json: { ...VALIDATION, ...answer } })
      const response = await route.fetch()
      const stored: unknown = await response.json()
      return route.fulfill({ response, json: { ...(typeof stored === 'object' ? stored : {}), ...held } })
    },
  )
  await page.goto(`/admin/team/${person}?locale=de`)
}

async function leaveOut(page: Page, fields: readonly string[]): Promise<void> {
  await page.route('**/api/admin/schema*', async (route) => {
    const response = await route.fetch()
    const schema: unknown = await response.json()
    const collections = isRecord(schema) && Array.isArray(schema.collections) ? schema.collections.filter(isRecord) : []
    const reshaped = collections.map((entry) => (entry.name === 'team' ? { ...entry, editorOwned: fields } : entry))
    await route.fulfill({ response, json: { ...(isRecord(schema) ? schema : {}), collections: reshaped } })
  })
}

const frame = (target: Locator): Promise<string> =>
  target.evaluate((element) => {
    const { borderTopColor, boxShadow } = getComputedStyle(element)
    return `${borderTopColor} ${boxShadow}`
  })

function outline(target: Locator): Promise<string> {
  return target.evaluate((element) => getComputedStyle(element).outlineStyle)
}

test('files a page points at that do not exist any more are listed above it, and each link lands on and marks the file it means', async ({
  page,
  adminApi,
}) => {
  const picture = idOf(await adminApi.upload('steg.png', blankPng(24, 16)))
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'steg',
      title: 'Steg',
      status: 'draft',
      body: [
        { id: 'b1', type: 'hero', props: { heading: 'Am Steg', image: GONE } },
        { id: 'b2', type: 'gallery', props: { images: [picture, GONE] } },
      ],
    }),
  )
  try {
    await page.goto(`/admin/pages/${id}?locale=de`)
    const notice = page.locator('.editor__limits-alert')
    await expect(notice).toHaveCount(1)
    await expect(notice).toContainText('An 2 Stellen gibt es die gewählte Datei nicht mehr')
    await expect(notice.getByRole('link')).toHaveText(['Hero (Position 1) › Bild', 'Galerie (Position 2) › Bilder'])
    await expect(
      page.frameLocator('.block-preview iframe').getByRole('button', { name: 'Galerie, Position 2', exact: true }),
    ).toBeAttached()
    expect(await violations(page)).toEqual([])

    await notice.getByRole('link').nth(1).click()
    const row = page.locator('.ui-sort-row').filter({ hasText: 'Datei nicht gefunden' })
    const cause = row.locator('.ui-sort-row__warning')
    await expect(cause).toBeFocused()
    await expect(cause).toHaveText(
      'Diese Datei gibt es nicht mehr. Lösung: Eine andere Datei wählen oder die fehlende entfernen.',
    )
    await expect.poll(() => outline(row)).toBe('solid')
    expect(await violations(page)).toEqual([])

    await notice.getByRole('link').nth(0).focus()
    await page.keyboard.press('Enter')
    const field = page.locator('[data-field-key="image"]')
    const replace = field.getByRole('button', { name: 'Datei ersetzen' })
    await expect(replace).toBeFocused()
    await expect(replace).toHaveCSS('outline-style', 'solid')
    await expect.poll(() => outline(field)).toBe('solid')
    await expect(row).toHaveCount(0)

    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect.poll(() => outline(field)).toBe('none')
  } finally {
    await adminApi.call('DELETE', `/pages/${id}`)
  }
})

test('a save refused for an entry deleted meanwhile lists the field with its cause, and the link lands on it', async ({
  page,
  adminApi,
}) => {
  const department = idOf(await adminApi.call('POST', '/departments', { locale: 'de', name: 'Werft am Steg' }))
  const person = idOf(await adminApi.call('POST', '/team', { locale: 'de', name: 'Jonas Steg', status: 'draft' }))
  try {
    await page.goto(`/admin/team/${person}?locale=de`)
    const field = page.locator('[data-field-key="department"]')
    await field.getByRole('combobox').click()
    await page.getByRole('option', { name: 'Werft am Steg' }).click()
    await adminApi.call('DELETE', `/departments/${department}`)
    await saveButton(page).click()

    const notice = page.locator('.editor__error')
    await expect(notice).toHaveClass(/ui-alert--warning/)
    await expect(notice.locator('.ui-message-lines__message')).toHaveText('Nicht gespeichert. Fehlerhaftes Feld:')
    await expect(notice.getByRole('listitem')).toHaveText(['Abteilung: Den gewählten Eintrag gibt es nicht mehr.'])
    await expect(notice).toContainText('Einen anderen Eintrag wählen oder den fehlenden entfernen.')
    const error = field.locator('.ui-field__error, .ui-field__warning')
    await expect(error.locator('.ui-message-lines__message')).toHaveText('Den gewählten Eintrag gibt es nicht mehr.')
    await expect(error.locator('.fix-line')).toHaveText(
      'Lösung: Einen anderen Eintrag wählen oder den fehlenden entfernen.',
    )

    await notice.getByRole('link', { name: 'Abteilung' }).focus()
    await page.keyboard.press('Enter')
    await expect(field.getByRole('combobox')).toBeFocused()
    await expect(field.locator('.ui-combobox__anchor')).toHaveCSS('outline-style', 'solid')
  } finally {
    await adminApi.raw('DELETE', `/team/${person}`)
    await adminApi.raw('DELETE', `/departments/${department}`)
  }
})

test('a field that holds a file which is gone wears the frame of every other field, and both notices keep the order of the form', async ({
  page,
  adminApi,
}) => {
  const person = idOf(await adminApi.call('POST', '/team', { locale: 'de', name: 'Jonas Steg', status: 'draft' }))
  try {
    await openHolding(
      page,
      person,
      { photo: GONE, department: GONE },
      {
        code: 'DANGLING_REF',
        error: 'team: dangling',
        step: 'references.check:team',
        details: {
          fields: [
            { field: 'photo', message: 'references media/x which does not exist' },
            { field: 'department', message: 'references departments/x which does not exist' },
          ],
          refs: [
            { field: 'photo', to: 'media', id: GONE },
            { field: 'department', to: 'departments', id: GONE },
          ],
        },
      },
    )
    const photo = page.locator('[data-field-key="photo"] .field-media__item')
    const department = page.locator('[data-field-key="department"] .ui-combobox__anchor')
    await expect(page.locator('.editor__limits-alert').getByRole('link')).toHaveText(['Abteilung', 'Foto'])
    const before = await frame(department)
    expect(await frame(photo)).toBe(before)

    await page.getByRole('textbox', { name: 'Interne Telefonnummer' }).fill('4711')
    await saveButton(page).click()
    await expect(page.locator('.editor__error').getByRole('link')).toHaveText(['Abteilung', 'Foto'])
    await expect.poll(() => frame(department)).not.toBe(before)
    expect(await frame(photo)).toBe(await frame(department))
  } finally {
    await adminApi.raw('DELETE', `/team/${person}`)
  }
})

test('a save refused by mouse puts the focus ring on the button that replaces the file and opens no tooltip over it', async ({
  page,
  adminApi,
}) => {
  const picture = idOf(await adminApi.upload('steg-foto.png', blankPng(24, 16)))
  const person = idOf(await adminApi.call('POST', '/team', { locale: 'de', name: 'Jonas Steg', status: 'draft' }))
  try {
    await openHolding(
      page,
      person,
      { photo: picture },
      {
        error: 'team: photo is refused',
        step: 'content.update:team',
        details: { fields: [{ field: 'photo', message: 'is refused' }] },
      },
    )
    await page.getByRole('textbox', { name: 'Interne Telefonnummer' }).fill('4711')
    await saveButton(page).click()
    const replace = page.locator('[data-field-key="photo"]').getByRole('button', { name: 'steg-foto.png ersetzen' })
    await expect(replace).toBeFocused()
    await expect(replace).toHaveCSS('outline-style', 'solid')
    await page.waitForTimeout(600)
    await expect(page.locator('.ui-tooltip')).toHaveCount(0)

    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(replace).toBeFocused()
    await expect(page.locator('.ui-tooltip')).toHaveText(/steg-foto\.png ersetzen/)
  } finally {
    await adminApi.raw('DELETE', `/team/${person}`)
    await adminApi.raw('DELETE', `/media/${picture}`)
  }
})

test('a field the form leaves out and that points at nothing is named above it, and emptied there, given back and emptied again it lets the save through', async ({
  page,
  adminApi,
}) => {
  const department = idOf(await adminApi.call('POST', '/departments', { locale: 'de', name: 'Netzboden' }))
  const person = idOf(
    await adminApi.call('POST', '/team', { locale: 'de', name: 'Merle Netz', status: 'draft', department }),
  )
  await leaveOut(page, ['department'])
  let recreated: string | undefined
  try {
    await page.goto(`/admin/team/${person}?locale=de`)
    await page.locator('[data-field-key="name"] input').fill('Merle Netzer')
    await expect(page.locator('[data-field-key="department"]')).toHaveCount(0)
    await adminApi.call('DELETE', `/team/${person}`)
    await adminApi.call('DELETE', `/departments/${department}`)
    await saveButton(page).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Neu anlegen' }).click()

    const refusal = page.locator('.editor__error')
    await expect(refusal).toHaveText('Nicht gespeichert. Der Grund steht im Hinweis darüber.')
    await expect(refusal.getByRole('link')).toHaveCount(0)
    const notice = page.locator('.editor__unshown')
    const lead = notice.getByText('Speichern wird an 1 Stelle abgelehnt, die dieses Formular nicht zeigt:')
    await expect(lead).toBeFocused()
    await expect(lead).toHaveCSS('outline-style', 'solid')
    await expect(notice.getByRole('listitem')).toHaveText('Abteilung: Den gewählten Eintrag gibt es nicht mehr.')
    expect(await violations(page)).toEqual([])

    await page.keyboard.press('Enter')
    await expect(notice.getByRole('listitem')).toHaveCount(1)
    await notice.getByRole('button', { name: '„Abteilung“ leeren' }).press('Enter')
    await expect(notice).toContainText('Mit dem nächsten Speichern geleert: Abteilung.')
    await expect(notice.getByRole('listitem')).toHaveCount(0)
    await expect(refusal).toHaveCount(0)
    await expect(notice.getByRole('button', { name: '„Abteilung“ wiederherstellen' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(notice.getByRole('listitem')).toHaveText('Abteilung: Den gewählten Eintrag gibt es nicht mehr.')
    await expect(notice.getByRole('button', { name: '„Abteilung“ leeren' })).toBeFocused()
    await page.keyboard.press('Enter')
    expect(await violations(page)).toEqual([])

    const answered = page.waitForResponse(
      (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/team',
    )
    await page.getByRole('button', { name: 'Neu anlegen' }).click()
    const response = await answered
    expect(response.status()).toBe(200)
    const body: unknown = await response.json()
    if (!isRecord(body)) throw new Error('expected the created entry')
    recreated = idOf(body)
    expect((await adminApi.call('GET', `/admin/team/${recreated}?locale=de`)).department).toBeNull()
    await expect(notice).toHaveCount(0)
  } finally {
    if (recreated !== undefined) await adminApi.raw('DELETE', `/team/${recreated}`)
    await adminApi.raw('DELETE', `/team/${person}`)
    await adminApi.raw('DELETE', `/departments/${department}`)
  }
})

test('a double click on a button above the form takes one field out, and the keyboard goes on at once', async ({
  page,
  adminApi,
}) => {
  const person = idOf(await adminApi.call('POST', '/team', { locale: 'de', name: 'Merle Netz', status: 'draft' }))
  await leaveOut(page, ['department', 'photo'])
  try {
    await openHolding(page, person, { photo: GONE, department: GONE }, {})
    const notice = page.locator('.editor__unshown')
    const buttons = notice.getByRole('button')
    await expect(notice.getByRole('listitem')).toHaveCount(2)
    const names = await buttons.allTextContents()
    await buttons.first().dblclick()
    await expect(notice.getByRole('listitem')).toHaveCount(1)
    await expect(notice).toContainText('Mit dem nächsten Speichern geleert:')
    await expect(buttons).toHaveText([(names[0] ?? '').replace('leeren', 'wiederherstellen'), names[1] ?? ''])

    await expect(buttons.first()).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(buttons).toHaveText(names)
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(notice.getByRole('listitem')).toHaveCount(0)
    await expect(buttons).toHaveText(names.map((name) => name.replace('leeren', 'wiederherstellen')))
  } finally {
    await adminApi.raw('DELETE', `/team/${person}`)
  }
})
