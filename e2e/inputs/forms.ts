import { randomUUID } from 'node:crypto'
import { correctFolder, correctName } from '@michaelthielemann/kestrel-contracts/helpers/identifiers'
import { withoutUnstorableCharacters } from '@michaelthielemann/kestrel-contracts/helpers/text-characters'
import { correctFileName } from '@michaelthielemann/kestrel-media-default/names'
import type { Locator, Page } from '@playwright/test'
import { idOf, isRecord, type Api } from '../support/api.ts'
import { SAVE_BUTTON } from '../support/editor.ts'
import { ADMIN } from '../support/env.ts'
import { headerAction } from '../support/header.ts'
import { gradientPng } from '../support/png.ts'
import { BLANK_TEXTS, formText, type TextEntry } from './entries.ts'
import type { FormId } from './form-files.ts'

/** A form of the admin whose text goes through its own code instead of a field component. */
export interface TextForm {
  entry: TextEntry
  /** Opens the form anew and returns its text control. */
  open(page: Page, api: Api): Promise<Locator>
  /** The button that sends the form. */
  button(page: Page): Locator
  /** What a button that cannot be pressed means: the text is refused, or the form holds what it held when it was opened, no text. */
  disabled: 'refused' | 'no text'
  /** The entered text in the body of the request. */
  sent(body: unknown): unknown
}

const NO_FOLDER_NAME = [
  ...BLANK_TEXTS,
  'line break',
  'CRLF',
  'CR',
  'blank lines',
  'inner spaces',
  'HTML',
  'script',
  'special characters',
  'decomposed character',
  'zero-width space',
  'U+2028',
]

const storedName = (entered: string): string => correctName(entered).value
const storedFolder = (entered: string): string => correctFolder(entered).value
const storedFileName = (entered: string): string => correctFileName(entered.trim()).value

const at =
  (...path: Array<string | number>) =>
  (body: unknown): unknown =>
    path.reduce<unknown>(
      (value, key) => (Array.isArray(value) ? value[Number(key)] : isRecord(value) ? value[key] : undefined),
      body,
    )
const dialog = (page: Page): Locator => page.getByRole('dialog')
const confirm = (page: Page): Locator => dialog(page).locator('.ui-dialog__footer .ui-button--primary')
const saveRecord = (page: Page): Locator => page.locator(SAVE_BUTTON)

const unique = (name: string): string => `inputs-${name}-${randomUUID().slice(0, 8)}`

async function openPage(page: Page, api: Api): Promise<void> {
  const slug = unique('page')
  const id = idOf(
    await api.call('POST', '/pages', {
      locale: 'de',
      slug,
      title: slug,
      status: 'draft',
      body: [{ id: 'b0', type: 'prose', props: { body: '<p>Text</p>' } }],
    }),
  )
  await page.goto(`/admin/pages/${id}?locale=de`)
}

async function openFile(page: Page, api: Api): Promise<Locator> {
  const name = `${unique('file')}.png`
  await api.upload(name, gradientPng(8, 8))
  await page.goto('/admin/media')
  return page.locator('[data-test^="file-"]').filter({ hasText: name }).or(page.getByRole('button', { name })).first()
}

async function openViewer(page: Page, api: Api): Promise<void> {
  await (await openFile(page, api)).dblclick()
  await dialog(page).locator('.media-viewer').waitFor()
}

async function chooseLast(page: Page, form: Locator): Promise<void> {
  await form.locator('.ui-select__field').first().click()
  await page.getByRole('option').last().click()
}

async function menuGaveFocusBack(page: Page): Promise<void> {
  await page.getByRole('menu').waitFor({ state: 'detached' })
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        setTimeout(done, 0)
      }),
  )
}

/** Every form with a text of its own that the test site has. The files that hold them are in `FORM_FILES`. */
export const TEXT_FORMS: Readonly<Record<Exclude<FormId, 'comment on a step'>, TextForm>> = {
  'alias of a block': {
    entry: formText('text of a block'),
    async open(page, api) {
      await openPage(page, api)
      await page.locator('[data-block-id="b0"] .block-tree__node-label').click()
      await page.locator('.block-alias summary').click()
      return page.locator('.block-alias input')
    },
    button: saveRecord,
    disabled: 'no text',
    sent: at('blockAliases', 'de', 'b0'),
  },
  'meta title': {
    entry: formText('text of a page'),
    async open(page, api) {
      await openPage(page, api)
      return page.locator('.seo-fields__title input')
    },
    button: saveRecord,
    disabled: 'no text',
    sent: at('seo', 'title'),
  },
  'meta description': {
    entry: formText('text of a page', { multiline: true }),
    async open(page, api) {
      await openPage(page, api)
      return page.locator('.seo-fields__desc textarea')
    },
    button: saveRecord,
    disabled: 'no text',
    sent: at('seo', 'description'),
  },
  'name of a version': {
    entry: formText('name of a version', { stores: withoutUnstorableCharacters }),
    async open(page, api) {
      await openPage(page, api)
      await headerAction(page, 'Versionen')
      return page.locator('.history-details__label input')
    },
    button: (page) => page.locator('.history-details__label + * button'),
    disabled: 'no text',
    sent: at('label'),
  },
  'name of a new user': {
    entry: formText('name', { refuses: BLANK_TEXTS, stores: storedName }),
    async open(page) {
      await page.goto('/admin/system?tab=users')
      await page.getByRole('button', { name: 'Benutzer anlegen' }).first().click()
      for (const password of await dialog(page).locator('input[type=password]').all())
        await password.fill('a-long-passphrase-1')
      await dialog(page).getByRole('checkbox').first().click()
      return dialog(page).locator('input[autocomplete=username]')
    },
    button: confirm,
    disabled: 'refused',
    sent: at('username'),
  },
  'new name of a user': {
    entry: formText('name', { refuses: BLANK_TEXTS, stores: storedName }),
    async open(page, api) {
      const username = unique('user')
      await api.call('POST', '/me/confirm-password', { password: ADMIN.password })
      await api.call('POST', '/users', { username, password: 'a-long-passphrase-1', roles: ['editor'] })
      await page.goto('/admin/system?tab=users')
      await page.locator('.users__table tr').filter({ hasText: username }).getByRole('button').first().click()
      await page.getByRole('menuitem').first().click()
      return dialog(page).locator('input[autocomplete=username]')
    },
    button: confirm,
    disabled: 'refused',
    sent: at('username'),
  },
  'new folder': {
    entry: formText('folder', { refuses: NO_FOLDER_NAME, stores: storedFolder }),
    async open(page) {
      await page.goto('/admin/media')
      await page.locator('[data-test="media-new-folder"]').click()
      return dialog(page).getByRole('textbox')
    },
    button: confirm,
    disabled: 'refused',
    sent: at('path'),
  },
  'new name of a folder': {
    entry: formText('folder', { refuses: NO_FOLDER_NAME, stores: storedFolder }),
    async open(page, api) {
      const path = unique('folder')
      await api.call('POST', '/media/folders', { path })
      await page.goto('/admin/media')
      await page.locator('.media-grid__tile--folder').filter({ hasText: path }).click({ button: 'right' })
      await page.getByRole('menuitem', { name: 'Umbenennen', exact: true }).click()
      await menuGaveFocusBack(page)
      return dialog(page).getByRole('textbox')
    },
    button: confirm,
    disabled: 'refused',
    sent: at('path'),
  },
  'name of a file': {
    entry: formText('name', { refuses: BLANK_TEXTS, stores: storedFileName }),
    async open(page, api) {
      await (await openFile(page, api)).click()
      return page.locator('.media-detail__form input').first()
    },
    button: (page) => page.locator('.media-detail__form [type=submit]'),
    disabled: 'refused',
    sent: at('filename'),
  },
  'alternative text of a file': {
    entry: formText('text of a file'),
    async open(page, api) {
      await openViewer(page, api)
      return dialog(page).locator('.media-viewer__details textarea').first()
    },
    button: confirm,
    disabled: 'no text',
    sent: at('alt'),
  },
  'title of a file': {
    entry: formText('text of a file'),
    async open(page, api) {
      await openViewer(page, api)
      return dialog(page).locator('.media-viewer__details input[type=text]').first()
    },
    button: confirm,
    disabled: 'no text',
    sent: at('title'),
  },
  'description of a file': {
    entry: formText('text of a file', { multiline: true }),
    async open(page, api) {
      await openViewer(page, api)
      return dialog(page).locator('.media-viewer__details textarea').last()
    },
    button: confirm,
    disabled: 'no text',
    sent: at('description'),
  },
  'tool of a file': {
    entry: formText('text of a file', { stores: withoutUnstorableCharacters }),
    async open(page, api) {
      await openViewer(page, api)
      await chooseLast(page, dialog(page).locator('.media-viewer__provenance'))
      return dialog(page).locator('.media-viewer__provenance input[type=text]').first()
    },
    button: confirm,
    disabled: 'no text',
    sent: at('provenance', 'tool'),
  },
  'model of a file': {
    entry: formText('text of a file', { stores: withoutUnstorableCharacters }),
    async open(page, api) {
      await openViewer(page, api)
      await chooseLast(page, dialog(page).locator('.media-viewer__provenance'))
      return dialog(page).locator('.media-viewer__provenance input[type=text]').last()
    },
    button: confirm,
    disabled: 'no text',
    sent: at('provenance', 'model'),
  },
}

/** The comment on a workflow step. It needs a website with a workflow, so it is not among {@link TEXT_FORMS}. */
export const STEP_COMMENT: TextForm = {
  entry: formText('comment', { multiline: true }),
  async open(page, api) {
    const slug = unique('post')
    await page.goto(
      `/admin/blog/${idOf(await api.call('POST', '/blog', { locale: 'de', slug, title: slug, status: 'draft', body: [] }))}?locale=de`,
    )
    await page.getByRole('button', { name: 'Veröffentlichen', exact: true }).click()
    return dialog(page).locator('textarea')
  },
  button: confirm,
  disabled: 'refused',
  sent: at('comment'),
}
