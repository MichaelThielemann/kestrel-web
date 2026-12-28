import type { Locator, Page } from '@playwright/test'
import { createBlocks, inputField, openBlock } from '../../inputs/site.ts'
import { idOf, type Api } from '../../support/api.ts'
import { save, treeBlock } from '../../support/editor.ts'
import { ADMIN_STATE, BASE_URL } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })

let counter = 0
async function heroPage(adminApi: Api, cta: Record<string, unknown>): Promise<string> {
  counter += 1
  const slug = `link-${String(counter)}-${String(Date.now())}`
  return idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug,
      title: slug,
      status: 'draft',
      body: [{ id: 'h', type: 'hero', props: { heading: 'Start', cta } }],
    }),
  )
}

async function openHero(page: Page, id: string): Promise<void> {
  await page.goto(`/admin/pages/${id}?locale=de`)
  if ((page.viewportSize()?.width ?? 1440) < 641)
    await page
      .locator('.editor3__switch')
      .getByText(/Struktur|Structure/)
      .click()
  await treeBlock(page, 'Hero').click()
}

const storedBody = async (adminApi: Api, id: string): Promise<string> =>
  JSON.stringify(await adminApi.call('GET', `/admin/pages/${id}?locale=de`))
const field = (page: Page) => page.locator('.block-fields .ui-field').filter({ has: page.locator('.ui-link__row') })

test('an address with spaces at its edges loses them when the field is left, with a note', async ({
  page,
  adminApi,
}) => {
  const id = await heroPage(adminApi, { type: 'external', url: 'https://example.com' })
  await openHero(page, id)
  const input = field(page).locator('.ui-link__row input').first()
  await input.fill('  https://example.com/a  ')
  await input.press('Tab')
  await expect(input).toHaveValue('https://example.com/a')
  await expect(field(page)).toContainText('Leerzeichen entfernt.')
  await save(page)
  expect(await storedBody(adminApi, id)).toContain('"url":"https://example.com/a"')
})

test('an e-mail address with an umlaut domain is stored as typed, and one without @ is stored with a hint', async ({
  page,
  adminApi,
}) => {
  const id = await heroPage(adminApi, { type: 'email', email: 'a@example.com' })
  await openHero(page, id)
  const input = field(page).locator('.ui-link__row input').first()
  await input.fill('info@müller.example')
  await input.press('Tab')
  await save(page)
  expect(await storedBody(adminApi, id)).toContain('"email":"info@müller.example"')
  await input.fill('info.example.com')
  await input.press('Tab')
  await expect(field(page)).toContainText('Keine E-Mail-Adresse: Das @ fehlt.')
  await save(page)
  expect(await storedBody(adminApi, id)).toContain('"email":"info.example.com"')
})

const SHOTS = process.env.KESTREL_E2E_SHOTS

for (const lang of ['de', 'en']) {
  for (const width of [1440, 390]) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`a link text without an address is warned about, ${lang}, ${String(width)} px, ${scheme}`, async ({
        page,
        context,
        adminApi,
      }) => {
        await context.addCookies([{ name: 'kestrel-admin-lang', value: lang, url: BASE_URL }])
        await page.emulateMedia({ colorScheme: scheme })
        await page.setViewportSize({ width, height: 900 })
        const id = await heroPage(adminApi, { type: 'external', url: 'https://example.com', label: 'Kontakt' })
        await openHero(page, id)
        const input = field(page).locator('.ui-link__row input').first()
        const shot = async (name: string) => {
          if (SHOTS === undefined) return
          await field(page).scrollIntoViewIfNeeded()
          await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${String(width)}-${scheme}.png` })
        }
        await input.fill('  https://example.com/a  ')
        await input.press('Tab')
        await expect(field(page).locator('.ui-note-line--info')).toBeVisible()
        await shot('note')
        await input.fill('')
        await input.press('Tab')
        await expect(field(page)).toContainText(
          lang === 'de'
            ? 'Ohne Adresse wird der Linktext nicht gespeichert.'
            : 'Without an address the link text is not saved.',
        )
        await shot('warning')
        await field(page)
          .getByRole('group', { name: /Link-Typ|Link type/ })
          .getByRole('button')
          .nth(2)
          .click()
        await input.fill('  info.example.com  ')
        await input.press('Tab')
        await expect(field(page)).toContainText(lang === 'de' ? 'Das @ fehlt.' : 'the @ is missing')
        await shot('note-hint')
        await field(page)
          .getByRole('group', { name: /Link-Typ|Link type/ })
          .getByRole('button')
          .nth(1)
          .click()
        await input.fill('  ')
        await input.press('Tab')
        await expect(field(page).locator('.ui-link-settings__trigger')).toBeFocused()
        await shot('note-warning')
      })
    }
  }
}

const DESKTOP_LIGHT = { width: 1440, scheme: 'light' } as const
const PHONE_DARK = { width: 390, scheme: 'dark' } as const

async function appearance(page: Page, { width, scheme }: typeof DESKTOP_LIGHT | typeof PHONE_DARK): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme })
  await page.setViewportSize({ width, height: 900 })
}

async function picture(
  page: Page,
  shown: Locator,
  name: string,
  { width, scheme }: typeof DESKTOP_LIGHT | typeof PHONE_DARK,
): Promise<void> {
  if (SHOTS === undefined) return
  await shown.scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${SHOTS}/${name}-${String(width)}-${scheme}.png` })
}

test('a link text without an address is still there after another block was selected, and the entry saves without the link', async ({
  page,
  adminApi,
}) => {
  const id = idOf(
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: `link-kept-${String(Date.now())}`,
      title: 'Behalten',
      status: 'draft',
      body: [
        { id: 'h', type: 'hero', props: { heading: 'Start' } },
        { id: 'p', type: 'prose', props: { body: '<p>Text</p>' } },
      ],
    }),
  )
  await openHero(page, id)
  await field(page).locator('.ui-link__row input').first().fill('')
  await field(page).getByRole('button', { name: 'Link-Einstellungen' }).click()
  await page.getByRole('textbox', { name: 'Linktext' }).fill('Zum Fahrplan')
  await page.keyboard.press('Escape')
  await expect(field(page)).toContainText('Ohne Adresse wird der Linktext nicht gespeichert.')
  await page.locator(`[data-block-id="p"] .block-tree__node-label`).click()
  await expect(field(page)).toHaveCount(0)
  await page.locator(`[data-block-id="h"] .block-tree__node-label`).click()
  await expect(field(page)).toContainText('Ohne Adresse wird der Linktext nicht gespeichert.')
  await field(page).getByRole('button', { name: 'Link-Einstellungen' }).click()
  await expect(page.getByRole('textbox', { name: 'Linktext' })).toHaveValue('Zum Fahrplan')
  await page.keyboard.press('Escape')
  await page
    .locator('.block-fields')
    .getByRole('textbox', { name: /Überschrift/ })
    .fill('Start neu')
  await save(page)
  const stored = await storedBody(adminApi, id)
  expect(stored).toContain('Start neu')
  expect(stored).not.toContain('Zum Fahrplan')
})

for (const look of [DESKTOP_LIGHT, PHONE_DARK]) {
  const at = `${String(look.width)} px`

  test(`a link in a repeater row is corrected, hinted at and warned about, ${at}`, async ({ page, adminApi }) => {
    await appearance(page, look)
    const id = await createBlocks(adminApi, `link-row-${String(look.width)}-${String(Date.now())}`, [
      {
        rows: [
          {
            webLink: { type: 'external', url: 'https://example.com', label: 'Kontakt' },
            mail: { type: 'email', email: 'a@example.com' },
          },
        ],
      },
    ])
    if (look.width < 641) {
      await page.goto(`/admin/pages/${id}?locale=de`)
      await page.locator('.editor3__switch').getByText('Struktur').click()
      await page.locator(`[data-block-id="b0"] .block-tree__node-label`).click()
    } else await openBlock(page, id)
    const web = inputField(page, 'row', 'webLink')
    await web.locator('.ui-link__row input').first().fill(' https://example.com/a ')
    await web.locator('.ui-link__row input').first().press('Tab')
    await expect(web).toContainText('Leerzeichen entfernt.')
    const mail = inputField(page, 'row', 'mail')
    await mail.locator('.ui-link__row input').first().fill('info.example.com')
    await mail.locator('.ui-link__row input').first().press('Tab')
    await expect(mail).toContainText('Das @ fehlt.')
    await picture(page, mail, 'row-hint', look)
    await web.locator('.ui-link__row input').first().fill('')
    await expect(web).toContainText('Ohne Adresse wird der Linktext nicht gespeichert.')
    await picture(page, web, 'row-warning', look)
    await web.locator('.ui-link__row input').first().fill(' https://example.com/b ')
    await web.locator('.ui-link__row input').first().press('Tab')
    await save(page)
    const stored = await storedBody(adminApi, id)
    expect(stored).toContain('"url":"https://example.com/b"')
    expect(stored).toContain('"email":"info.example.com"')
  })

  test(`a link of the navigation is corrected and warned about, ${at}`, async ({ page, adminApi }) => {
    await appearance(page, look)
    await page.goto('/admin/settings')
    const navigation = page.getByRole('group', { name: 'Navigation', exact: true })
    await navigation.locator('.ui-repeater__add').last().click()
    const row = navigation.locator('.ui-repeater__rows').first().locator('> .ui-repeater__row-wrap').last()
    await row
      .getByRole('textbox', { name: 'Label' })
      .first()
      .fill(`Fahrplan ${String(look.width)}`)
    await row.getByText('URL', { exact: true }).first().click()
    const address = row.locator('.ui-link__text-wrap input').first()
    await row.getByRole('button', { name: 'Link-Einstellungen' }).click()
    await page.getByRole('textbox', { name: 'Linktext' }).fill('Zum Fahrplan')
    await page.keyboard.press('Escape')
    await expect(row).toContainText('Ohne Adresse wird der Linktext nicht gespeichert.')
    await picture(page, address, 'navigation-warning', look)
    await address.fill('  /fahrplan  ')
    await address.press('Tab')
    await expect(address).toHaveValue('/fahrplan')
    await expect(row).toContainText('Leerzeichen entfernt.')
    await picture(page, address, 'navigation-note', look)
    await save(page)
    const settings = JSON.stringify(await adminApi.call('GET', '/settings'))
    expect(settings).toContain('"url":"/fahrplan"')
    await page.setViewportSize({ width: DESKTOP_LIGHT.width, height: 900 })
    await row.locator('.ui-repeater__remove').first().click()
    await save(page)
  })

  test(`the rich text link panel says what it cannot do and hints at an address without @, ${at}`, async ({
    page,
    adminApi,
  }) => {
    await appearance(page, look)
    const id = idOf(
      await adminApi.call('POST', '/pages', {
        locale: 'de',
        slug: `link-text-${String(look.width)}-${String(Date.now())}`,
        title: 'Text mit Link',
        status: 'draft',
        body: [{ id: 'p', type: 'prose', props: { body: '<p>Ein Wort und noch eins</p>' } }],
      }),
    )
    await page.goto(`/admin/pages/${id}?locale=de`)
    if (look.width < 641) await page.locator('.editor3__switch').getByText('Struktur').click()
    await page.locator(`[data-block-id="p"] .block-tree__node-label`).click()
    const text = page.locator('.block-fields .ProseMirror')
    await text.click()
    await page.locator('.block-fields .ui-rt-toolbar').getByRole('button', { name: 'Link', exact: true }).click()
    const panel = page.locator('.block-fields .ui-rt-toolbar__link')
    await panel.locator('input').fill('mailto:info.example.com')
    await expect(panel).toContainText('Das @ fehlt.')
    await panel.locator('input').press('Enter')
    await expect(panel).toContainText('Kein Text ist markiert')
    await picture(page, panel, 'richtext-hint', look)
    await text.press('ControlOrMeta+a')
    await panel.locator('input').fill('  mailto:info@example.com  ')
    await panel.locator('input').press('Enter')
    await expect(panel).toContainText('Noch nicht übernommen: Erneut „Übernehmen“ wählen.')
    await picture(page, panel, 'richtext-note', look)
    await page.evaluate(() => new Promise((shown) => requestAnimationFrame(() => setTimeout(shown, 0))))
    await panel.locator('input').press('Enter')
    await expect(text.locator('a')).toHaveAttribute('href', 'mailto:info@example.com')
    await save(page)
    expect(await storedBody(adminApi, id)).toContain('href=\\"mailto:info@example.com\\"')
  })

  test(`the result of a bulk job leads to the entries it corrected, ${at}`, async ({ page, adminApi }) => {
    await appearance(page, look)
    const ids: string[] = []
    for (const [n, title] of ['Fahrplan', 'Anfahrt zum Gelände', 'Kontakt'].entries()) {
      ids.push(
        idOf(
          await adminApi.call('POST', '/pages', {
            locale: 'de',
            slug: `link-job-${String(n)}-${String(look.width)}-${String(Date.now())}`,
            title,
            status: 'draft',
          }),
        ),
      )
    }
    const job = {
      id: 'j1',
      action: 'publish',
      collection: 'pages',
      body: { locale: 'de', status: 'published' },
      query: {},
      total: 3,
      done: 3,
      failed: 0,
      open: 0,
      retryable: 0,
      state: 'finished',
      expiresAt: 4_000_000_000_000,
    }
    const items = ids.map((id) => ({
      id,
      _corrected: {
        corrections: [{ path: '/body/0/props/cta/url', changes: ['edge-white-space'], locale: 'de' }],
        total: 1,
      },
    }))
    await page.route(/\/api\/admin\/bulk-jobs(\?|$)/, (route) => route.fulfill({ json: { items: [job], total: 1 } }))
    await page.route(/\/api\/admin\/bulk-jobs\/j1(\?|$)/, (route) =>
      route.fulfill({
        json: {
          ...job,
          failures: { items: [], total: 0 },
          left: { items: [], total: 0 },
          corrected: { items, total: 3 },
        },
      }),
    )
    await page.goto('/admin/pages?locale=de')
    await page.locator('.bulk-notice').getByRole('button', { name: 'Ergebnis ansehen' }).click()
    const dialog = page.getByRole('dialog')
    const links = dialog.locator('.restore-notice a')
    await expect(links).toHaveCount(3)
    const first = links.filter({ hasText: 'Fahrplan' })
    await expect(first).toHaveCount(1)
    await picture(page, dialog, 'bulk-corrected', look)
    await first.click()
    await expect(page).toHaveURL(new RegExp(`/admin/pages/${ids[0] ?? ''}\\?locale=de$`))
  })

  test(`a phone number without digits and an internal link without an entry say so, ${at}`, async ({
    page,
    adminApi,
  }) => {
    await appearance(page, look)
    const id = await heroPage(adminApi, { type: 'tel', tel: '030 1234' })
    await openHero(page, id)
    const input = field(page).locator('.ui-link__row input').first()
    await input.fill('Zentrale')
    await input.press('Tab')
    await expect(field(page)).toContainText('Keine Telefonnummer: Ziffern fehlen.')
    await picture(page, field(page), 'tel-hint', look)
    await field(page).getByRole('button', { name: 'Link-Einstellungen' }).click()
    await page.getByRole('textbox', { name: 'Linktext' }).fill('Zum Fahrplan')
    await page.keyboard.press('Escape')
    await field(page).getByRole('group', { name: 'Link-Typ' }).getByRole('button').first().click()
    await expect(field(page)).toContainText('Ohne Eintrag wird der Linktext nicht gespeichert.')
    await picture(page, field(page), 'internal-no-entry', look)
  })

  test(`a link field that is only shown says nothing about its address, ${at}`, async ({ page, adminApi }) => {
    await appearance(page, look)
    const id = await heroPage(adminApi, { type: 'email', email: 'info.example.com', label: 'Kontakt' })
    await page.route(/\/api\/admin\/schema(\?|$)/, async (route) => {
      const response = await route.fetch()
      const readOnly = (await response.text()).replaceAll('"update":', '"withheld":')
      await route.fulfill({ response, body: readOnly })
    })
    await openHero(page, id)
    await expect(field(page).locator('.ui-link__row input').first()).toHaveAttribute('readonly', '')
    await expect(field(page)).not.toContainText('Das @ fehlt.')
    await picture(page, field(page), 'read-only', look)
  })

  test(`leaving with a link text that has no address asks first, ${at}`, async ({ page, adminApi }) => {
    await appearance(page, look)
    const title = `Ohne Link ${String(look.width)} ${String(Date.now())}`
    await adminApi.call('POST', '/pages', {
      locale: 'de',
      slug: `link-leave-${String(look.width)}-${String(Date.now())}`,
      title,
      status: 'draft',
      body: [{ id: 'h', type: 'hero', props: { heading: 'Start' } }],
    })
    await page.goto('/admin/pages?locale=de')
    await page.getByRole('link', { name: title }).first().click()
    if (look.width < 641) await page.locator('.editor3__switch').getByText('Struktur').click()
    await treeBlock(page, 'Hero').click()
    await field(page).getByRole('button', { name: 'Link-Einstellungen' }).click()
    await page.getByRole('textbox', { name: 'Linktext' }).fill('Zum Fahrplan')
    await page.keyboard.press('Escape')
    await page.goBack()
    const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'))
    await expect(dialog).toContainText(
      'Der Linktext in „Call to action“ geht verloren: Ohne Adresse wird er nicht gespeichert.',
    )
    await expect(dialog).not.toContainText('seit dem letzten Speichern')
    await picture(page, dialog, 'leave-held', look)
  })

  test(`the internal link panel says that nothing is selected, ${at}`, async ({ page, adminApi }) => {
    await appearance(page, look)
    const id = idOf(
      await adminApi.call('POST', '/pages', {
        locale: 'de',
        slug: `link-internal-${String(look.width)}-${String(Date.now())}`,
        title: 'Interner Link',
        status: 'draft',
        body: [{ id: 'p', type: 'prose', props: { body: '<p>Ein Wort</p>' } }],
      }),
    )
    await page.goto(`/admin/pages/${id}?locale=de`)
    if (look.width < 641) await page.locator('.editor3__switch').getByText('Struktur').click()
    await page.locator(`[data-block-id="p"] .block-tree__node-label`).click()
    await page.locator('.block-fields .ProseMirror').click()
    const toolbar = page.locator('.block-fields .ui-rt-toolbar')
    await toolbar.getByRole('button', { name: 'Weitere Formatierungen' }).click()
    await page.getByRole('menuitemcheckbox', { name: 'Interner Link' }).click()
    const panel = page.locator('.block-fields .ui-rt-toolbar__link')
    await page.getByRole('combobox', { name: 'Sammlung' }).click()
    await page.getByRole('option', { name: 'Seiten' }).click()
    await page.getByRole('combobox', { name: 'Eintrag wählen …' }).click()
    await page.getByRole('option').first().click()
    await panel.getByRole('button', { name: 'Übernehmen' }).click()
    await expect(panel).toContainText('Kein Text ist markiert')
    await picture(page, panel, 'internal-panel', look)
  })
}
