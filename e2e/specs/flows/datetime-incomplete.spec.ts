import type { Page } from '@playwright/test'
import { type Api, idOf, isRecord } from '../../support/api.ts'
import { save } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

const berlin = (year: number, month: number, day: number, hour: number, minute: number): number =>
  Date.UTC(year, month - 1, day, hour - 1, minute)

async function stored(adminApi: Api, id: string): Promise<Record<string, unknown>> {
  const post = await adminApi.call('GET', `/blog/${id}?locale=de`)
  return isRecord(post) ? post : {}
}

async function openPost(page: Page, id: string) {
  await page.goto(`/admin/blog/${id}?locale=de`)
  const date = page.getByRole('group', { name: 'Beginn', exact: true })
  await expect(date).toBeVisible()
  return { date, time: page.getByRole('textbox', { name: 'Beginn: Uhrzeit' }) }
}

test('a date without a time is not saved, is named at the field, and clearing both parts saves an empty value', async ({
  page,
  adminApi,
}) => {
  const when = berlin(2026, 11, 24, 9, 30)
  const id = idOf(
    await adminApi.call('POST', '/blog', {
      locale: 'de',
      slug: 'halber-wert',
      title: 'Halber Wert',
      status: 'published',
      starts: when,
    }),
  )

  const first = await openPost(page, id)
  await expect(first.time).toHaveValue('09:30')
  await first.time.fill('')
  await first.time.press('Tab')

  const writes: string[] = []
  page.on('request', (request) => {
    if (['POST', 'PUT', 'PATCH'].includes(request.method()) && new URL(request.url()).pathname.startsWith('/api/blog'))
      writes.push(request.url())
  })
  await page.getByRole('button', { name: 'Speichern' }).click()
  const field = page.locator('[data-field-key="starts"]')
  await expect(field).toContainText('Uhrzeit fehlt.')
  await expect(field).toContainText('Lösung: Uhrzeit ergänzen oder Datum leeren.')
  await expect(page.locator('.editor__error')).toContainText('Beginn: Uhrzeit fehlt.')
  await expect(first.time).toHaveAttribute('aria-invalid', 'true')
  await expect(first.date).not.toHaveAttribute('aria-invalid', 'true')
  await expect(first.time).toBeFocused()
  expect(writes).toEqual([])
  expect((await stored(adminApi, id)).starts).toBe(when)

  await page.reload()
  const again = await openPost(page, id)
  await expect(again.time).toHaveValue('09:30')
  expect((await stored(adminApi, id)).starts).toBe(when)

  await again.time.fill('')
  await again.time.press('Tab')
  for (const part of ['Tag', 'Monat', 'Jahr']) {
    await again.date.getByRole('spinbutton', { name: part, exact: true }).click()
    for (let i = 0; i < 4; i += 1) await page.keyboard.press('Backspace')
  }
  await expect(page.getByText(/Uhrzeit fehlt|Datum fehlt/)).toHaveCount(0)
  await save(page)
  expect((await stored(adminApi, id)).starts ?? null).toBeNull()
})
