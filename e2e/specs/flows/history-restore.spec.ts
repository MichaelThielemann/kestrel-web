import { idOf } from '../../support/api.ts'
import { saveButton } from '../../support/editor.ts'
import { ADMIN_STATE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { headerAction } from '../../support/header.ts'

test.use({ storageState: ADMIN_STATE })

test('restoring the oldest version from the history shows its content in the editor and serves it to visitors, and keeps the newer version in the history', async ({
  page,
  adminApi,
  visitor,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: 'verlauf',
      title: 'Erste Fassung',
      status: 'published',
      body: [{ id: 'r1', type: 'prose', props: { body: '<p>Text der ersten Fassung.</p>' } }],
    }),
  )
  try {
    await adminApi.write('PATCH', `/pages/${id}`, {
      locale: 'de',
      title: 'Zweite Fassung',
      body: [{ id: 'r1', type: 'prose', props: { body: '<p>Text der zweiten Fassung.</p>' } }],
    })
    expect(await (await visitor.get('/verlauf')).text()).toContain('Text der zweiten Fassung.')

    await page.goto(`/admin/pages/${id}?locale=de`)
    await expect(page.getByRole('textbox', { name: 'Titel', exact: true })).toHaveValue('Zweite Fassung')
    await headerAction(page, 'Versionen')
    const history = page.getByRole('dialog', { name: 'Versionen' })
    const versions = history.getByRole('listbox', { name: 'Versionen, neueste zuerst' }).getByRole('option')
    await expect(versions).toHaveCount(2)
    await expect(versions.first()).toContainText('Aktuell')
    await versions.last().click()
    await history.getByRole('button', { name: 'Wiederherstellen', exact: true }).click()

    const confirm = page.getByRole('dialog', { name: 'Diese Version wiederherstellen?' })
    const restored = page.waitForResponse(
      (response) => response.ok() && /\/restore$/.test(new URL(response.url()).pathname),
    )
    await confirm.getByRole('button', { name: 'Wiederherstellen', exact: true }).click()
    await restored

    await expect(page.getByRole('dialog', { name: 'Diese Version wiederherstellen?' })).toBeHidden()
    await expect(versions).toHaveCount(3)
    await expect(versions.first()).toContainText('Wiederhergestellt')
    await page.keyboard.press('Escape')
    await expect(history).toBeHidden()
    await expect(page.getByRole('textbox', { name: 'Titel', exact: true })).toHaveValue('Erste Fassung')
    await expect(saveButton(page)).toBeDisabled()

    const response = await visitor.get('/verlauf')
    expect(response.status()).toBe(200)
    const html = await response.text()
    expect(html).toMatch(/<title>[^<]*Erste Fassung[^<]*<\/title>/)
    expect(html).toContain('Text der ersten Fassung.')
    expect(html).not.toContain('Text der zweiten Fassung.')
  } finally {
    await adminApi.raw('DELETE', `/pages/${id}`)
  }
})
