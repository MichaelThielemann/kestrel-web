import type { Page } from '@playwright/test'
import { idOf, isRecord } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { gradientPng } from '../../support/png.ts'

test.use({ storageState: ADMIN_STATE, locale: 'de-DE' })

const RUNNING = '/admin/transfer/exports/running'

async function fakeRunningExport(page: Page): Promise<void> {
  await page.route(/\/api\/admin\/schema(\?|$)/, async (route) => {
    const answer = await route.fetch()
    const schema: unknown = await answer.json()
    if (!isRecord(schema) || !isRecord(schema.capabilities)) throw new Error('no capabilities in the schema')
    await route.fulfill({
      response: answer,
      json: {
        ...schema,
        capabilities: { ...schema.capabilities, readRunningTransferExports: { method: 'GET', path: RUNNING } },
      },
    })
  })
  await page.route(`**/api${RUNNING}`, (route) =>
    route.fulfill({
      json: { items: [{ id: 'e1', kind: 'export', phase: 'packing', createdAt: 1, mine: false }], total: 1 },
    }),
  )
}

async function coveredControls(page: Page): Promise<string[]> {
  return page.locator('.transfer-notice').evaluate((notice) => {
    const box = notice.getBoundingClientRect()
    const found = new Set<string>()
    for (let x = box.left + 1; x < box.right; x += 6) {
      for (let y = box.top + 1; y < box.bottom; y += 6) {
        for (const hit of document.elementsFromPoint(x, y)) {
          if (notice.contains(hit)) continue
          const control = hit.closest(
            'button, a[href], input, select, textarea, label, [role=button], [role=checkbox], tr, li',
          )
          if (control && !control.closest('.ui-toasts') && !control.contains(notice))
            found.add(`${control.tagName} ${control.textContent?.trim().slice(0, 40) ?? ''}`)
        }
      }
    }
    return [...found]
  })
}

async function expectNothingCovered(page: Page): Promise<void> {
  const notice = page.locator('.transfer-notice')
  await expect(notice).toBeVisible()
  await expect(notice).toBeInViewport({ ratio: 1 })
  await expect(async () => expect(await coveredControls(page)).toEqual([])).toPass({ timeout: 5000 })
}

for (const width of [1440, 390]) {
  test(`the notice of a running transfer lies over no control at ${width} px`, async ({ page, adminApi }) => {
    const slug = `hinweis-${width}-${Date.now()}`
    let id = ''
    const pages: string[] = []
    const files: Promise<string>[] = []
    page.on('response', (response) => {
      if (response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/media')
        files.push(response.json().then(idOf))
    })
    for (let n = 0; n < 12; n += 1) {
      id = idOf(
        await adminApi.call('POST', '/pages', {
          locale: 'de',
          slug: `${slug}-${n}`,
          title: `Hinweis ${n}`,
          status: 'draft',
        }),
      )
      pages.push(id)
    }
    await page.setViewportSize({ width, height: 700 })
    await fakeRunningExport(page)

    await page.goto('/admin/pages')
    await page.getByRole('button', { name: 'Liste', exact: true }).click()
    await page.getByRole('checkbox', { name: 'Hinweis 11 auswählen' }).locator('visible=true').first().check()
    await expectNothingCovered(page)

    await page.goto(`/admin/pages/${id}?locale=de`)
    await expectNothingCovered(page)

    await page.goto('/admin/media')
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Hochladen' }).first().click()
    await (
      await chooser
    ).setFiles(
      Array.from({ length: 6 }, (_, n) => ({
        name: `${slug}-${n}.png`,
        mimeType: 'image/png',
        buffer: gradientPng(40 + n, 30, [30, 160, 90], [160, 30, 90]),
      })),
    )
    await page.getByRole('dialog', { name: 'Dateien hochladen' }).getByRole('button', { name: '6 hochladen' }).click()
    await expect.poll(() => files.length).toBe(6)
    const uploaded = await Promise.all(files)
    await expectNothingCovered(page)
    await page.goto('/admin/media')
    await page
      .getByRole('checkbox', { name: `${slug}-0.png auswählen` })
      .locator('visible=true')
      .first()
      .check()
    await expectNothingCovered(page)

    await page.goto('/admin/media?trash=1')
    await expectNothingCovered(page)
    await page.goto('/admin/pages?trash=1')
    await expectNothingCovered(page)

    for (const made of pages) await adminApi.call('DELETE', `/pages/${made}`)
    await adminApi.call('POST', '/media/trash', { ids: uploaded })
  })
}

test('a list row stays visible under a selection and the notice at 320 x 568', async ({ page, adminApi }) => {
  const title = `Schmal ${Date.now()}`
  const made: string[] = []
  for (let n = 0; n < 4; n += 1)
    made.push(
      idOf(
        await adminApi.call('POST', '/pages', {
          locale: 'de',
          slug: `schmal-${Date.now()}-${n}`,
          title: `${title} ${n}`,
          status: 'draft',
        }),
      ),
    )
  await page.setViewportSize({ width: 320, height: 568 })
  await fakeRunningExport(page)

  await page.goto('/admin/pages')
  await page.getByRole('button', { name: 'Liste', exact: true }).click()
  await expect(page.locator('.transfer-notice')).toBeVisible()
  await page
    .getByRole('checkbox', { name: `${title} 3 auswählen` })
    .locator('visible=true')
    .first()
    .check()

  const readable = () =>
    page.locator('#admin-main tbody tr').evaluateAll(
      (rows) =>
        rows.filter((row) => {
          const box = row.querySelector('input[type=checkbox]')?.getBoundingClientRect()
          if (box === undefined) return false
          return [box.top + 1, box.bottom - 1].every((y) =>
            row.contains(document.elementFromPoint(box.left + box.width / 2, y)),
          )
        }).length,
    )
  await expect(async () => expect(await readable()).toBeGreaterThanOrEqual(1)).toPass({ timeout: 5000 })
  await page.screenshot({ path: test.info().outputPath('narrow.png') })

  for (const id of made) await adminApi.call('DELETE', `/pages/${id}`)
})
