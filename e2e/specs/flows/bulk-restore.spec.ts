import type { Page } from '@playwright/test'
import { idOf, type Api } from '../../support/api.ts'
import { violations } from '../../support/axe.ts'
import { dropJobs } from '../../support/bulk-jobs.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { blankPng } from '../../support/png.ts'
import { purgeTrashed } from '../../support/trash.ts'

test.use({ storageState: ADMIN_STATE })

const COUNT = 22

async function createPages(api: Api, name: string, slug: string, live: number): Promise<string[]> {
  const ids: string[] = []
  for (let n = 0; n < COUNT; n += 1)
    ids.push(
      idOf(
        await api.call('POST', '/pages', {
          locale: 'de',
          slug: `${slug}-${n}`,
          title: `${name} ${String(n).padStart(2, '0')}`,
          status: n < live ? 'published' : 'draft',
        }),
      ),
    )
  return ids
}

async function removePages(api: Api, ids: readonly string[]): Promise<void> {
  for (const id of [...ids].reverse()) await api.raw('DELETE', `/pages/${id}`)
}

const button = (page: Page, name: string) => page.getByRole('dialog').getByRole('button', { name, exact: true })

test('restoring more than 20 entries asks before pages are public again, says which one stayed, and the bell leads back to the result', async ({
  page,
  adminApi,
  visitor,
}) => {
  test.setTimeout(180_000)
  const ids = await createPages(adminApi, 'Rückkehr', 'rueckkehr', 3)
  await removePages(adminApi, ids)
  ids.push(
    idOf(
      await adminApi.call('POST', '/pages', {
        locale: 'de',
        slug: 'rueckkehr-5',
        title: 'Neue Seite',
        status: 'draft',
      }),
    ),
  )
  try {
    await page.goto('/admin/pages?locale=de&trash=1')
    for (let n = 0; n < COUNT; n += 1)
      await page.getByRole('checkbox', { name: `Rückkehr ${String(n).padStart(2, '0')} auswählen` }).check()
    await page.getByRole('button', { name: 'Wiederherstellen', exact: true }).first().click()
    const question = page.getByRole('dialog', { name: `${COUNT} Einträge wiederherstellen?` })
    await expect(question.getByText(/^Diese 3 Einträge waren veröffentlicht\./)).toBeVisible()
    expect(await violations(page)).toEqual([])
    await question.getByRole('button', { name: `${COUNT} Einträge wiederherstellen`, exact: true }).click()

    const notice = page.locator('.bulk-notice')
    await expect(notice.getByText(`${COUNT - 1} Einträge in „Seiten“ wiederhergestellt, 1 mit Fehlern.`)).toBeVisible({
      timeout: 60_000,
    })
    await expect(page.getByRole('row', { name: /Rückkehr/ })).toHaveCount(1)
    await expect.poll(async () => (await visitor.get('/rueckkehr-0')).status()).toBe(200)

    await page.goto('/admin')
    await page.getByRole('button', { name: /^Benachrichtigungen/ }).click()
    await page
      .getByText('Auftrag „Wiederherstellen“ in „Seiten“ ist beendet, aber nicht alles ist erledigt.')
      .first()
      .click()
    await expect(page).toHaveURL(/\/admin\/pages$/)
    const result = page.getByRole('dialog', { name: `Wiederherstellen: 1 von ${COUNT} mit Fehlern` })
    await expect(result.getByRole('link', { name: 'Rückkehr 05' })).toHaveAttribute('href', '/admin/pages?trash=1')
    await expect(result.getByText(/gehört jetzt einem anderen Eintrag\./)).toBeVisible()
    await expect(
      result.getByText('Dem anderen Eintrag eine andere Adresse geben, dann diesen wiederherstellen.'),
    ).toBeVisible()
    await expect(result.getByRole('link', { name: /Neue Seite/ })).toBeVisible()
    expect(await violations(page)).toEqual([])
  } finally {
    await dropJobs(adminApi)
    await removePages(adminApi, ids)
    await purgeTrashed(adminApi, ids)
  }
})

test('a delete of more than 20 entries can be undone, also after the page was loaded again', async ({
  page,
  adminApi,
}) => {
  test.setTimeout(180_000)
  const ids = await createPages(adminApi, 'Zurück', 'zurueck', 2)
  try {
    await page.goto('/admin/pages?locale=de&perPage=100')
    await page.getByRole('button', { name: 'Liste', exact: true }).click()
    await page.getByRole('searchbox').first().fill('Zurück')
    await expect(page.locator('#admin-main tbody tr')).toHaveCount(COUNT)
    await page.getByRole('checkbox', { name: 'Alle Zeilen auf dieser Seite auswählen' }).check()
    await page.getByRole('button', { name: 'Löschen', exact: true }).first().click()
    await button(page, `${COUNT} Einträge löschen`).click()

    const notice = page.locator('.bulk-notice')
    await expect(notice.getByText(`${COUNT} Einträge aus „Seiten“ in den Papierkorb verschoben.`)).toBeVisible({
      timeout: 60_000,
    })
    await notice.getByRole('button', { name: 'Rückgängig' }).click()
    const question = page.getByRole('dialog', { name: `${COUNT} Einträge wiederherstellen?` })
    await expect(question).toContainText(`2 der ${COUNT} Einträge waren veröffentlicht.`)
    await expect(question.getByRole('button', { name: 'Abbrechen' })).toBeFocused()
    await question.getByRole('button', { name: 'Abbrechen' }).click()

    await page.reload()
    await notice.getByRole('button', { name: 'Rückgängig' }).click()
    await expect(question).toContainText('Was veröffentlicht war, ist danach sofort wieder öffentlich.')
    await expect(question).not.toContainText('Einträge waren veröffentlicht')
    expect(await violations(page)).toEqual([])
    await question.getByRole('button', { name: `${COUNT} Einträge wiederherstellen`, exact: true }).click()
    await expect(page.locator('.ui-toasts').getByText(`${COUNT} Einträge in „Seiten“ wiederhergestellt`)).toBeVisible({
      timeout: 60_000,
    })
    await expect(notice).toHaveCount(0)
    for (const [n, id] of ids.entries())
      expect(await adminApi.call('GET', `/admin/pages/${id}?locale=de`)).toMatchObject({
        id,
        status: n < 2 ? 'published' : 'draft',
      })
    expect(await adminApi.call('GET', '/admin/bulk-jobs')).toMatchObject({ total: 0 })
  } finally {
    await dropJobs(adminApi)
    await removePages(adminApi, ids)
    await purgeTrashed(adminApi, ids)
  }
})

test('a restore of more than 20 entries offers the languages removed on their own and the deleted files they use', async ({
  page,
  adminApi,
}) => {
  test.setTimeout(180_000)
  const ids = await createPages(adminApi, 'Rest', 'rest', 0)
  const file = idOf(await adminApi.upload('rest-titelbild.png', blankPng(20, 20)))
  const [first = '', second = ''] = ids
  try {
    await adminApi.write('PATCH', `/pages/${first}`, { locale: 'de', shareImage: file })
    for (const [n, id] of [first, second].entries()) {
      await adminApi.write('PATCH', `/pages/${id}`, {
        locale: 'en',
        slug: `rest-en-${n}`,
        title: `Rest ${n}`,
        status: 'draft',
      })
      await adminApi.write('DELETE', `/pages/${id}/translations/en`)
    }
    await adminApi.write('PATCH', `/pages/${first}`, { status: 'published' })
    await removePages(adminApi, ids)
    await adminApi.call('POST', '/media/trash', { ids: [file] })

    await page.goto('/admin/pages?locale=de&trash=1&perPage=100')
    for (let n = 0; n < COUNT; n += 1)
      await page.getByRole('checkbox', { name: `Rest ${String(n).padStart(2, '0')} auswählen`, exact: true }).check()
    await page.getByRole('button', { name: 'Wiederherstellen', exact: true }).first().click()
    await button(page, `${COUNT} Einträge wiederherstellen`).click()

    const notice = page.locator('.bulk-notice')
    await expect(notice).toContainText('liegen noch im Papierkorb', { timeout: 60_000 })
    await notice.getByRole('button', { name: 'Ergebnis ansehen' }).click({ timeout: 60_000 })
    const result = page.locator('[role="dialog"]').first()
    await expect(result.getByRole('heading', { name: '2 weitere Sprachen liegen noch im Papierkorb' })).toBeVisible()
    await expect(result.getByText('Rest 00 (Englisch)')).toBeVisible()
    await expect(result.getByText('rest-titelbild.png')).toBeVisible()
    expect(await violations(page)).toEqual([])
    const offer = result.locator('.ui-dialog__footer').getByRole('button', { name: 'Auch wiederherstellen' })
    await offer.click()

    const question = page.getByRole('dialog').filter({ hasText: 'Rest 00 (Englisch)' }).last()
    await expect(page.locator('[role="dialog"]')).toHaveCount(2)
    await expect(question.locator(':focus')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(page.locator('[role="dialog"]')).toHaveCount(1)
    await expect(result.locator(':focus')).toHaveCount(1)

    await offer.click()
    await page.locator('[role="dialog"]').last().getByRole('button', { name: 'Wiederherstellen', exact: true }).click()
    await expect(page.locator('[role="dialog"]')).toHaveCount(1)
    await expect(offer).toHaveCount(0)
    await expect(result.locator(':focus')).toHaveCount(1)

    await expect
      .poll(async () => (await adminApi.raw('GET', `/admin/pages/${first}?locale=en`)).body.title, { timeout: 30_000 })
      .toBe('Rest 0')
    await expect.poll(async () => (await adminApi.raw('GET', `/media/${file}`)).status).toBe(200)
    await result.getByRole('button', { name: 'Schließen', exact: true }).last().click()
    await expect(page.locator('#admin-main tbody tr').filter({ hasText: /Rest [01](?![0-9])/ })).toHaveCount(0)
  } finally {
    await dropJobs(adminApi)
    await removePages(adminApi, ids)
    await purgeTrashed(adminApi, ids)
  }
})
