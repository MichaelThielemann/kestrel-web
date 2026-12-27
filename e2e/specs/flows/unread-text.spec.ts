import { idOf, isRecord, type Api } from '../../support/api.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { storeBlocks } from '../../support/stored-values.ts'

test.use({ storageState: ADMIN_STATE })

const DEPTH = 513
const CAUSE = 'Im Text sind mehr HTML-Elemente ineinander verschachtelt als erlaubt.'
const prose = (id: string, body: string): Record<string, unknown> => ({ id, type: 'prose', props: { body } })
const nested = (text: string): string => `${'<b>'.repeat(DEPTH)}${text}${'</b>'.repeat(DEPTH)}`

async function germanStatus(adminApi: Api, id: string): Promise<Record<string, unknown>> {
  const { items } = await adminApi.call('GET', `/admin/publish-status/pages/${id}`)
  const entry: unknown = Array.isArray(items)
    ? items.find((candidate: unknown) => isRecord(candidate) && candidate.locale === 'de')
    : undefined
  if (!isRecord(entry)) throw new Error('no German status')
  return entry
}

test('a stored text the server does not read is missing for a visitor, and the editor names its block, its field and the way out', async ({
  page,
  adminApi,
  visitor,
}) => {
  const slug = `tiefer-text-${Date.now()}`
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug,
      title: 'Tiefer Text',
      status: 'published',
      body: [prose('t1', '<p>Erster Text</p>'), prose('t2', '<p>Zweiter Text</p>')],
    }),
  )
  try {
    storeBlocks(id, [prose('t1', '<p>Erster Text</p>'), prose('t2', nested('Verschachtelt'))])
    await adminApi.write('PATCH', `/pages/${id}`, { locale: 'de', title: 'Tiefer Text neu' })
    await expect.poll(async () => String((await germanStatus(adminApi, id)).staleError)).toContain('markup-too-deep')

    const answer = await visitor.get(`/${slug}`)
    expect(answer.status()).toBe(200)
    expect(answer.headers()['x-kestrel-render-problems']).toBe('1')
    const html = await answer.text()
    expect(html).toContain('Erster Text')
    expect(html).not.toContain('markup-too-deep')

    await page.goto(`/admin/pages/${id}?locale=de`)
    await page.locator('.editor-status').click()
    const row = page.locator('.editor-status-details .render-failure__row')
    await expect(row).toHaveCount(1)
    await expect(row).toContainText('(Position 2)')
    await expect(row).toContainText(`Text: ${CAUSE}`)
    await expect(page.locator('.editor-status-details')).toContainText(
      'Den Text ohne Formatierung neu einfügen, dann speichern.',
    )
    await expect(page.locator('.editor-status-details').getByRole('button', { name: 'Seite neu rendern' })).toHaveCount(
      0,
    )

    await adminApi.write('PATCH', `/pages/${id}`, {
      locale: 'de',
      body: [prose('t1', '<p>Erster Text</p>'), prose('t2', '<p>Verschachtelt</p>')],
    })
    await expect.poll(() => germanStatus(adminApi, id)).toMatchObject({ state: 'live', staleError: null })
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})

test('a drawing the server does not read is refused at its file, with the cause and the way out', async ({ page }) => {
  const drawing = `<svg xmlns="http://www.w3.org/2000/svg">${'<g>'.repeat(DEPTH)}<path d="M0 0h9v9z"/>${'</g>'.repeat(DEPTH)}</svg>`
  await page.goto('/admin/media')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Hochladen', exact: true }).click()
  await (await chooser).setFiles([{ name: 'plan.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(drawing) }])
  const dialog = page.getByRole('dialog', { name: 'Dateien hochladen' })
  await dialog.getByRole('button', { name: '1 hochladen' }).click()

  const uploads = page.getByRole('list', { name: 'Uploads' })
  await expect(uploads).toContainText('In der Zeichnung sind mehr Elemente ineinander verschachtelt als erlaubt.')
  await expect(uploads).toContainText('Gruppierungen auflösen oder die Zeichnung neu exportieren.')
  await expect(page.getByText('markup-too-deep')).toHaveCount(0)
})
