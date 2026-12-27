import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { idOf, isRecord } from '../../support/api.ts'
import { saveButton } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { ringCut } from '../../support/focus-ring.ts'

test.use({ storageState: ADMIN_STATE })

const field = (type: string, label: { en: string; de: string }, fields?: Record<string, unknown>) => ({
  type,
  label,
  required: false,
  unique: false,
  localized: false,
  ...(fields ? { options: { fields } } : {}),
})
const steps = field('repeater', { en: 'Steps', de: 'Schritte' }, { title: field('text', { en: 'Title', de: 'Titel' }) })
const cells = { label: field('text', { en: 'Label', de: 'Beschriftung' }), steps }
const lists = {
  facts: field('repeater', { en: 'Facts', de: 'Fakten' }, cells),
  links: field('repeater', { en: 'Links', de: 'Verweise' }, cells),
}
const tooLong = 'Länger als erlaubt'
const rows = () => [
  { label: 'Erste', steps: [] },
  { label: tooLong, steps: [] },
  { label: 'Dritte', steps: [{ title: 'Eins' }, { title: tooLong }] },
]

function recordedAnswer(name: string): Record<string, unknown> {
  const recorded: unknown = JSON.parse(
    readFileSync(
      new URL(`../../../layers/admin/app/actions/__fixtures__/errors/${name}.json`, import.meta.url),
      'utf8',
    ),
  )
  if (!isRecord(recorded) || !isRecord(recorded.body)) throw new Error(`no recorded answer ${name}`)
  return recorded.body
}

async function withTwoLists(page: Page, collection: string, answer: Record<string, unknown>): Promise<void> {
  await page.route('**/api/admin/schema*', async (route) => {
    const response = await route.fetch()
    const schema: unknown = await response.json()
    const collections = isRecord(schema) && Array.isArray(schema.collections) ? schema.collections.filter(isRecord) : []
    const reshaped = collections.map((entry) => {
      const layout: unknown[] = Array.isArray(entry.fieldLayout) ? entry.fieldLayout : []
      if (entry.name !== collection || !isRecord(entry.fields)) return entry
      return {
        ...entry,
        fields: { ...entry.fields, ...lists },
        fieldLayout: [...layout, ...Object.keys(lists).map((name) => ({ kind: 'row', fields: [name], tracks: [1] }))],
      }
    })
    await route.fulfill({ response, json: { ...(isRecord(schema) ? schema : {}), collections: reshaped } })
  })
  const record = new RegExp(`^/api/(admin/)?${collection}(/(?!presence$)[^/]+)?$`)
  await page.route(
    (url) => record.test(url.pathname),
    async (route) => {
      if (route.request().method() !== 'GET') return route.fulfill({ status: 400, json: answer })
      const response = await route.fetch()
      const stored: unknown = await response.json()
      return route.fulfill({ response, json: { ...(isRecord(stored) ? stored : {}), facts: rows(), links: rows() } })
    },
  )
}

async function saveAndFollow(page: Page): Promise<void> {
  const list = (name: string) => page.locator(`[data-field-key="${name}"]`)
  await list('facts').getByRole('textbox', { name: 'Beschriftung' }).first().fill('Geändert')
  await saveButton(page).click()

  const notice = page.locator('.editor__error')
  await expect(notice.locator('.ui-message-lines__message')).toHaveText('Nicht gespeichert. Fehlerhafte Felder:')
  await expect(list('links').getByRole('textbox', { name: 'Beschriftung' }).and(page.locator(':focus'))).toHaveValue(
    tooLong,
  )
  await expect(notice.getByRole('listitem')).toHaveText([
    /^Verweise › Zeile 2 › Beschriftung: .*12/,
    /^Verweise › Zeile 3 › Schritte › Zeile 2 › Titel: .*12/,
  ])
  await expect(list('facts').locator('.ui-repeater__marker-text')).toHaveCount(0)
  for (const [place, name] of [
    ['Verweise › Zeile 2 › Beschriftung', 'Beschriftung'],
    ['Verweise › Zeile 3 › Schritte › Zeile 2 › Titel', 'Titel'],
  ] as const) {
    await notice.getByRole('link', { name: place }).click()
    const refused = list('links').getByRole('textbox', { name }).and(page.locator(':focus'))
    await expect(refused).toHaveValue(tooLong)
    await expect(refused).toHaveAccessibleDescription(/12/)
  }
}

test('the settings of a page mark and open the refused rows of their second list', async ({ page, adminApi }) => {
  const slug = `row-refusals-${Date.now()}`
  const id = idOf(
    await adminApi.write('POST', '/pages', { locale: 'de', slug, title: slug, status: 'draft', body: [] }),
  )
  await withTwoLists(page, 'pages', recordedAnswer('page-rows'))
  await page.goto(`/admin/pages/${id}?locale=de`)
  await saveAndFollow(page)
})

test('the settings mark and open the refused rows of their second list', async ({ page }) => {
  await withTwoLists(page, 'settings', recordedAnswer('settings-rows'))
  await page.goto('/admin/system?tab=settings')
  await saveAndFollow(page)
})

test('the settings frame the field that the notice leads to on all sides', async ({ page }) => {
  await withTwoLists(page, 'settings', {
    error: 'refused',
    code: 'VALIDATION',
    retryable: false,
    details: { fields: [{ field: 'facts', message: 'is refused' }] },
  })
  await page.goto('/admin/system?tab=settings')
  const facts = page.locator('[data-field-key="facts"]')
  await facts.getByRole('textbox', { name: 'Beschriftung' }).first().fill('Geändert')
  await saveButton(page).click()
  await page.locator('.editor__error').getByRole('link', { name: 'Fakten' }).click()
  await expect(facts).toHaveCSS('outline-style', 'solid')
  expect(await ringCut(facts)).toBe(0)
})

test('a block marks and opens the link of the row that the server refuses', async ({ page, adminApi }) => {
  const slug = `block-row-refusals-${Date.now()}`
  const target = { type: 'external', url: 'https://example.com' }
  const body = [
    {
      id: 'f1',
      type: 'fields',
      props: {
        rows: [
          { title: 'Erste', target },
          { title: 'Zweite', target },
        ],
      },
    },
  ]
  const id = idOf(await adminApi.write('POST', '/pages', { locale: 'de', slug, title: slug, status: 'draft', body }))
  const answer = {
    error: 'refused',
    code: 'VALIDATION',
    retryable: false,
    step: 'validate.check:pages.body',
    details: { problems: [{ path: '/0/props/rows/1/target/url', message: 'must match pattern "^/"' }] },
  }
  await page.route(new RegExp(`/api/pages/${id}\\b`), (route) =>
    route.request().method() === 'GET' ? route.fallback() : route.fulfill({ status: 400, json: answer }),
  )
  await page.goto(`/admin/pages/${id}?locale=de`)
  await page.locator('[data-field-key="title"]').getByRole('textbox').first().fill('Geändert')
  await saveButton(page).click()

  const notice = page.locator('.editor__error')
  await expect(notice.locator('.ui-message-lines__message')).toHaveText('Nicht gespeichert. Fehlerhaftes Feld:')
  await notice.getByRole('link', { name: /› Zeilen › Zeile 2 › Link$/ }).click()
  const row = page.locator('.block-fields [data-field-key="rows"] .ui-repeater__row').nth(1)
  await expect(row.locator('[data-field-key="target"]')).toContainText('Ungültiges Format.')
  expect(await row.evaluate((element) => element.contains(document.activeElement))).toBe(true)
})
