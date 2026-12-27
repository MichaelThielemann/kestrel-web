import type { Locator, Page } from '@playwright/test'
import { type Api, idOf, isRecord } from '../../support/api.ts'
import { save, treeBlock } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const berlin = (year: number, month: number, day: number, hour: number, minute: number): number =>
  Date.UTC(year, month - 1, day, hour - 1, minute)

async function typeEnd(range: Locator, label: string, digits: string): Promise<void> {
  await range
    .getByRole('group', { name: label, exact: true })
    .getByRole('spinbutton', { name: 'Tag', exact: true })
    .click()
  await range.page().keyboard.type(digits)
}

async function openPost(page: Page, id: string): Promise<{ period: Locator; hours: Locator }> {
  await page.goto(`/admin/blog/${id}?locale=de`)
  const period = page.getByRole('group', { name: 'Veranstaltungszeitraum', exact: true })
  await expect(period).toBeVisible()
  return { period, hours: page.getByRole('group', { name: 'Öffnungszeiten', exact: true }) }
}

async function stored(adminApi: Api, id: string): Promise<Record<string, unknown>> {
  const post = await adminApi.call('GET', `/blog/${id}?locale=de`)
  return isRecord(post) ? post : {}
}

test('a date range and a time range are entered, saved, shown after a reload and edited', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/blog', {
      locale: 'de',
      slug: 'zeitraum-ablauf',
      title: 'Zeitraum',
      status: 'published',
    }),
  )

  const first = await openPost(page, id)
  await typeEnd(first.period, 'Von', '24112026')
  await first.period.getByRole('textbox', { name: 'Von: Uhrzeit' }).fill('09:30')
  await typeEnd(first.period, 'Bis', '28112026')
  await first.period.getByRole('textbox', { name: 'Bis: Uhrzeit' }).fill('18:00')
  await first.hours.getByRole('textbox', { name: 'Öffnungszeiten Von' }).fill('09:00')
  await first.hours.getByRole('textbox', { name: 'Bis', exact: true }).fill('17:30')
  await first.hours.getByRole('textbox', { name: 'Bis', exact: true }).press('Tab')
  await save(page)
  expect(await stored(adminApi, id)).toMatchObject({
    period: { from: berlin(2026, 11, 24, 9, 30), to: berlin(2026, 11, 28, 18, 0) },
    hours: { from: '09:00', to: '17:30' },
  })

  await page.reload()
  const again = await openPost(page, id)
  const to = again.period.getByRole('group', { name: 'Bis', exact: true })
  await expect(to.getByRole('spinbutton', { name: 'Tag', exact: true })).toHaveText('28')
  await expect(again.period.getByRole('textbox', { name: 'Bis: Uhrzeit' })).toHaveValue('18:00')
  await expect(again.hours.getByRole('textbox', { name: 'Bis', exact: true })).toHaveValue('17:30')

  await again.period.getByRole('button', { name: 'Bis: Auswahl öffnen' }).click()
  const calendar = page.getByRole('dialog')
  await calendar.getByRole('button', { name: /29\. November 2026/ }).click()
  await save(page)
  expect((await stored(adminApi, id)).period).toEqual({
    from: berlin(2026, 11, 24, 9, 30),
    to: berlin(2026, 11, 29, 18, 0),
  })
})

test('an end before the start is named on the field and not saved', async ({ page, adminApi }) => {
  const id = idOf(
    await adminApi.call('POST', '/blog', {
      locale: 'de',
      slug: 'zeitraum-falsch',
      title: 'Zeitraum falsch',
      status: 'published',
      hours: { from: '17:30', to: null },
    }),
  )

  const { hours } = await openPost(page, id)
  await hours.getByRole('textbox', { name: 'Bis', exact: true }).fill('09:00')
  await hours.getByRole('textbox', { name: 'Bis', exact: true }).press('Tab')
  await page.getByRole('button', { name: 'Speichern', exact: true }).click()
  await expect(
    page.locator('[data-field-key="hours"]').getByText('Das Ende darf nicht vor dem Beginn liegen.'),
  ).toBeVisible()
  await expect(hours.getByRole('textbox', { name: 'Bis', exact: true })).toHaveAttribute('aria-invalid', 'true')
  expect((await stored(adminApi, id)).hours).toEqual({ from: '17:30', to: null })
})

test('an end before the start in a block is named on the field and not saved', async ({ page, adminApi }) => {
  const hours = { from: '17:30', to: null }
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'zeitraum-block',
      title: 'Zeitraum Block',
      status: 'published',
      body: [
        {
          id: 't1',
          type: 'event',
          props: {
            heading: 'Tag der offenen Tür',
            period: { from: Date.UTC(2026, 10, 24, 8, 30), to: Date.UTC(2026, 10, 28, 17, 0) },
            hours,
          },
        },
      ],
    }),
  )

  await page.goto(`/admin/pages/${id}?locale=de`)
  await treeBlock(page, 'Termin').click()
  const range = page.getByRole('group', { name: 'Öffnungszeiten', exact: true })
  await range.getByRole('textbox', { name: 'Bis', exact: true }).fill('09:00')
  await range.getByRole('textbox', { name: 'Bis', exact: true }).press('Tab')
  await page.getByRole('button', { name: 'Speichern', exact: true }).click()

  await expect(page.getByText('Das Ende darf nicht vor dem Beginn liegen.').first()).toBeVisible()
  await expect(range.getByRole('textbox', { name: 'Bis', exact: true })).toHaveAttribute('aria-invalid', 'true')
  const stored = await adminApi.call('GET', `/pages/${id}?locale=de`)
  expect(isRecord(stored) && Array.isArray(stored.body) ? stored.body : []).toMatchObject([{ props: { hours } }])
})
