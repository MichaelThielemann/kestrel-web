import type { Page } from '@playwright/test'
import { idOf, isRecord, type Api } from '../../support/api.ts'
import { violations } from '../../support/axe.ts'
import { paste } from '../../support/clipboard.ts'
import { save, saveButton, submitSave } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

async function openBounds(
  page: Page,
  adminApi: Api,
  slug: string,
  props: Record<string, unknown> = {},
  stored?: Record<string, unknown>,
) {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug,
      title: 'Grenzen',
      status: 'draft',
      body: [{ id: 'g1', type: 'bounds', props }],
    }),
  )
  if (stored) {
    await page.route(`**/api/admin/pages/${id}?*`, async (route) => {
      const response = await route.fetch()
      const entry: unknown = await response.json()
      await route.fulfill({
        response,
        json: { ...(isRecord(entry) ? entry : {}), body: [{ id: 'g1', type: 'bounds', props: stored }] },
      })
    })
  }
  await page.goto(`/admin/pages/${id}?locale=de`)
  await page.locator('.block-tree__node-label').filter({ hasText: 'Begrenzte Felder' }).click()
  const field = (key: string) => page.locator(`.block-fields [data-field-key="${key}"]`)
  await expect(field('line')).toBeVisible()
  const storedProps = async (): Promise<unknown> => {
    const entry = await adminApi.call('GET', `/admin/pages/${id}?locale=de`)
    const block: unknown = isRecord(entry) && Array.isArray(entry.body) ? entry.body[0] : undefined
    return isRecord(block) ? block.props : undefined
  }
  return {
    id,
    field,
    storedProps,
    notice: page.locator('.editor__limits-alert'),
    refusal: page.locator('.editor__error'),
  }
}

async function refusedWithoutRequest(page: Page): Promise<void> {
  const sent: string[] = []
  const listen = (request: { method: () => string; url: () => string }) => {
    const url = request.url()
    if (['PUT', 'PATCH', 'POST'].includes(request.method()) && url.includes('/pages') && !url.endsWith('/path-preview'))
      sent.push(url)
  }
  page.on('request', listen)
  await saveButton(page).click()
  await expect(page.locator('.editor__error')).toBeVisible()
  await page.waitForTimeout(300)
  page.off('request', listen)
  expect(sent).toEqual([])
}

test('a pasted text above its longest length stays whole, is named and refused, and is saved once it fits', async ({
  page,
  adminApi,
}) => {
  const { field, notice, refusal, storedProps } = await openBounds(page, adminApi, 'grenzen-text')
  const cause = 'Dieser Text hat 13 Zeichen, erlaubt sind höchstens 10.'
  for (const [key, control] of [
    ['line', 'input'],
    ['lines', 'textarea'],
  ] as const) {
    const input = field(key).locator(control)
    await input.click()
    await paste(page, { text: 'Zwölf Zeichen' })
    await expect(input).toHaveValue('Zwölf Zeichen')
    await expect(field(key).locator('.ui-field__counter')).toHaveText('13 / 10')
    await expect(field(key).locator('.ui-field__warning .ui-message-lines__message')).toHaveText(cause)
    await expect(field(key).locator('.ui-field__warning .fix-line')).toHaveText('Lösung: Den Text kürzen.')
  }
  await expect(notice).toContainText('2 Stellen')
  await expect(notice.getByRole('link')).toHaveText([
    'Begrenzte Felder (Position 1) › Eine Zeile',
    'Begrenzte Felder (Position 1) › Mehrere Zeilen',
  ])
  await refusedWithoutRequest(page)
  await expect(field('line').locator('input')).toBeFocused()
  await expect(field('line').locator('.ui-field__error .ui-message-lines__message')).toHaveText(cause)
  await expect(field('lines').locator('.ui-field__error')).toBeVisible()
  await expect(notice).toHaveCount(0)
  await expect(refusal.getByRole('listitem')).toHaveText([
    `Begrenzte Felder (Position 1) › Eine Zeile: ${cause}`,
    `Begrenzte Felder (Position 1) › Mehrere Zeilen: ${cause}`,
  ])
  await expect(refusal.locator('.fix-line')).toHaveText('Lösung: Den Text kürzen.')
  expect(await violations(page)).toEqual([])

  await field('line').locator('input').fill('Zehn Zeich')
  await expect(refusal.getByRole('listitem')).toHaveText([`Begrenzte Felder (Position 1) › Mehrere Zeilen: ${cause}`])
  await expect(field('lines').locator('.ui-field__error')).toBeVisible()
  await expect(page.locator('.block-tree__node--error')).toHaveCount(1)
  await field('lines').locator('textarea').fill('👍👍👍👍👍👍👍👍👍👍')
  await expect(field('lines').locator('.ui-field__counter')).toHaveText('10 / 10')
  await expect(refusal).toHaveCount(0)
  await expect(notice).toHaveCount(0)
  await save(page)
  expect(await storedProps()).toMatchObject({ line: 'Zehn Zeich', lines: '👍👍👍👍👍👍👍👍👍👍' })
})

test('line breaks pasted into a one-line field become spaces, and the field says so until the next change', async ({
  page,
  adminApi,
}) => {
  const { field } = await openBounds(page, adminApi, 'grenzen-umbruch')
  const input = field('line').locator('input')
  await input.click()
  await paste(page, { text: 'eins\r\nzwei\n' })
  await expect(input).toHaveValue('eins zwei')
  const note = field('line').locator('.ui-note-line--info')
  await expect(note).toHaveText('Zeilenumbrüche durch Leerzeichen ersetzt.')
  await input.press('End')
  await page.keyboard.type('!')
  await expect(note).toHaveCount(0)
  await input.fill('')
  await paste(page, { text: 'ohne Bruch\n' })
  await expect(input).toHaveValue('ohne Bruch')
  await expect(note).toHaveCount(0)
})

test('too many decimal places and lists below their minimum are refused at the field before the request', async ({
  page,
  adminApi,
}) => {
  const { id, field, storedProps } = await openBounds(page, adminApi, 'grenzen-unten', {})
  await field('price').locator('input').fill('1,239')
  await field('picks').getByText('A', { exact: true }).click()
  await refusedWithoutRequest(page)
  await expect(field('price').locator('.ui-field__error')).toHaveText('Darf höchstens 2 Nachkommastellen haben.')
  await expect(field('picks').locator('.ui-fieldset__error')).toContainText(
    'Es ist 1 Option gewählt, nötig sind mindestens 2.',
  )
  await expect(field('picks').locator('.ui-fieldset__error .fix-line')).toHaveText(
    'Lösung: Weitere Optionen wählen oder das Feld leeren.',
  )
  await field('price').locator('input').fill('1,23')
  await field('picks').getByText('B', { exact: true }).click()
  await save(page)
  expect(await storedProps()).toMatchObject({ price: 1.23, picks: ['a', 'b'] })
  expect(id).not.toBe('')
})

test('a relation field at its maximum is in order, offers no further entry and says why in its list', async ({
  page,
  adminApi,
}) => {
  const targets = await Promise.all(
    ['eins', 'zwei', 'drei', 'vier'].map(async (slug) =>
      idOf(
        await adminApi.call('POST', '/pages', {
          locale: 'de',
          slug: `ziel-${slug}`,
          title: `Ziel ${slug}`,
          status: 'draft',
        }),
      ),
    ),
  )
  const { field } = await openBounds(page, adminApi, 'grenzen-seiten', { pages: targets.slice(0, 2) })
  await field('pages').getByRole('combobox').click()
  const search = page.getByRole('combobox', { name: 'Suchen' })
  await search.fill('Ziel')
  const option = (name: string) => page.getByRole('option', { name: new RegExp(`Ziel ${name}`) })
  await option('drei').click()
  await expect(option('vier')).toHaveAttribute('aria-disabled', 'true')
  await expect(page.locator('.ui-combobox__limit')).toHaveText(
    'Grenze erreicht: höchstens 3 Einträge. Für einen weiteren zuerst einen entfernen.',
  )
  await option('vier').click({ force: true })
  await expect(field('pages').locator('.ui-field__counter')).toHaveText('3 von 3 Einträgen')
  expect(await violations(page)).toEqual([])
  await page.keyboard.press('Escape')
  await expect(field('pages').locator('.ui-field__warning')).toHaveCount(0)
  await expect(field('pages').locator('.is-warning')).toHaveCount(0)
  const answer = await submitSave(page)
  expect(answer.status()).toBeLessThan(300)
})

test('a list below its minimum is a warning once the editor leaves it, not while the first of its rows is added, and an error after a refused save', async ({
  page,
  adminApi,
}) => {
  const { field, notice } = await openBounds(page, adminApi, 'grenzen-verlassen')
  const said = field('rows').locator('.ui-fieldset__warning')
  await field('rows').getByRole('button', { name: 'Zeile hinzufügen' }).click()
  await page.keyboard.type('Erste')
  await expect(field('rows').getByRole('textbox')).toHaveValue('Erste')
  await expect(said).toHaveCount(0)
  await field('price').locator('input').focus()
  await expect(said).toContainText('Diese Liste hat 1 Zeile, nötig sind mindestens 2.')
  await expect(notice.getByRole('link')).toHaveText(['Begrenzte Felder (Position 1) › Zeilen'])
  await refusedWithoutRequest(page)
  await expect(said).toHaveCount(0)
  await expect(field('rows').locator('.ui-fieldset__error .fix-line')).toHaveText(
    'Lösung: Weitere Zeilen hinzufügen oder alle Zeilen löschen.',
  )
  await field('rows').getByRole('button', { name: 'Zeile hinzufügen' }).click()
  await expect(field('rows').locator('.ui-fieldset__error, .ui-fieldset__warning')).toHaveCount(0)
})

const textDef = (label: string, options: Record<string, unknown> = {}) => ({
  type: 'text',
  label,
  required: false,
  unique: false,
  localized: false,
  options,
})

async function withRowsInCollection(page: Page): Promise<void> {
  const rows = {
    type: 'repeater',
    label: 'Zeilen',
    required: false,
    unique: false,
    localized: false,
    options: { min: 2, max: 3, fields: { title: textDef('Titel', { maxLength: 10 }) } },
  }
  await page.route('**/api/admin/schema*', async (route) => {
    const response = await route.fetch()
    const schema: unknown = await response.json()
    const collections = isRecord(schema) && Array.isArray(schema.collections) ? schema.collections.filter(isRecord) : []
    const reshaped = collections.map((entry) => {
      const layout: unknown[] = Array.isArray(entry.fieldLayout) ? entry.fieldLayout : []
      if (entry.name !== 'pages' || !isRecord(entry.fields)) return entry
      return {
        ...entry,
        fields: { rows, ...entry.fields },
        fieldLayout: [{ kind: 'row', fields: ['rows'], tracks: [1] }, ...layout],
      }
    })
    await route.fulfill({ response, json: { ...(isRecord(schema) ? schema : {}), collections: reshaped } })
  })
}

for (const place of ['a block', 'the document'] as const) {
  test(`the rows of a list in ${place} stay in sight after a refused save, and the next one sends them`, async ({
    page,
    adminApi,
  }) => {
    if (place === 'the document') await withRowsInCollection(page)
    const { id, field, storedProps } = await openBounds(
      page,
      adminApi,
      `grenzen-sicht-${place === 'a block' ? 'block' : 'seite'}`,
    )
    if (place === 'the document') await page.locator('.block-tree__root').click()
    const list = place === 'a block' ? field('rows') : page.locator('[data-field-key="rows"]').first()
    const add = list.getByRole('button', { name: 'Zeile hinzufügen' })
    const seen = async (count: number) => {
      await expect(list.getByRole('textbox')).toHaveCount(count)
      for (const row of await list.locator('.ui-repeater__row').all()) {
        const box = await row.boundingBox()
        expect(box?.width ?? 0).toBeGreaterThan(100)
        expect(box?.height ?? 0).toBeGreaterThan(20)
      }
    }
    await add.click()
    await page.keyboard.type('Zu langer Titel')
    await refusedWithoutRequest(page)
    await seen(1)
    await list.getByRole('textbox').fill('Kurz')
    await add.click()
    await page.keyboard.type('Zweite')
    await seen(2)
    const rows = [{ title: 'Kurz' }, { title: 'Zweite' }]
    if (place === 'a block') {
      await save(page)
      expect(await storedProps()).toMatchObject({ rows })
      return
    }
    const written = page.waitForRequest(
      (request) => request.method() !== 'GET' && new URL(request.url()).pathname === `/api/pages/${id}`,
    )
    await saveButton(page).click()
    const body: unknown = (await written).postDataJSON()
    expect(body).toMatchObject({ rows })
  })
}

test('the click that leaves a field below its minimum still reaches its target, although the notice moves the page', async ({
  page,
  adminApi,
}) => {
  const { field, notice } = await openBounds(page, adminApi, 'grenzen-klick')
  await field('picks').getByRole('checkbox', { name: 'A', exact: true }).click()
  await page.locator('.block-tree__root').click({ delay: 200 })
  await expect(page.getByRole('textbox', { name: 'Titel', exact: true })).toBeVisible()
  await expect(notice.getByRole('link')).toHaveText(['Begrenzte Felder (Position 1) › Optionen'])
})

test('stored values outside a bound are named above the editor and at their field, in rows too, and do not hold up another change', async ({
  page,
  adminApi,
}) => {
  const { field, notice } = await openBounds(
    page,
    adminApi,
    'grenzen-gespeichert',
    {},
    { price: 1.234, picks: ['a'], rows: [{ title: 'Zu langer Titel' }, { title: 'kurz' }] },
  )
  await expect(notice.getByRole('link')).toHaveText([
    'Begrenzte Felder (Position 1) › Preis',
    'Begrenzte Felder (Position 1) › Optionen',
    'Begrenzte Felder (Position 1) › Zeilen › Zeile 1 › Titel',
  ])
  await expect(field('price').locator('.ui-field__warning')).toHaveText('Darf höchstens 2 Nachkommastellen haben.')
  await expect(field('picks').locator('.ui-fieldset__warning')).toContainText('Es ist 1 Option gewählt')
  expect(await violations(page)).toEqual([])

  await notice.getByRole('link').nth(2).click()
  await expect(field('rows').getByRole('textbox').first()).toBeFocused()
  await expect(field('rows').locator('.ui-field__warning').first()).toContainText(
    'Dieser Text hat 15 Zeichen, erlaubt sind höchstens 10.',
  )

  await page.locator('.block-tree__root').click()
  await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('Neue Überschrift')
  const answer = await submitSave(page)
  expect(answer.status()).toBeLessThan(300)
})
