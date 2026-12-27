import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { de } from '#kestrel-admin/i18n/de'
import { en } from '#kestrel-admin/i18n/en'
import type { BatchDeleteReport } from '../utils/collection-ops'
import CollectionDeleteDialog from './CollectionDeleteDialog.vue'

const site = vi.hoisted((): { locales: string[]; trash: boolean } => ({ locales: [], trash: false }))

vi.mock('#kestrel-admin/composables/useCapabilities', async (importOriginal) => {
  const actual = await importOriginal<typeof import('#kestrel-admin/composables/useCapabilities')>()
  return {
    ...actual,
    useCapabilities: () => {
      const capabilities = actual.useCapabilities()
      return {
        ...capabilities,
        hasVerb: (...args: Parameters<typeof capabilities.hasVerb>) =>
          (site.trash && args[1] === 'trash') || args[1] === 'readAny' || capabilities.hasVerb(...args),
        verbRoute: (type: string, _verb: string, params: { id: string }) => ({
          method: 'GET',
          path: `/admin/${type}/${params.id}`,
        }),
      }
    },
  }
})

vi.mock('#kestrel-admin/composables/useAdminApi', () => ({
  useAdminApi:
    () =>
    ({ path }: { path: string }) =>
      Promise.resolve({ id: path.split('/').pop() }),
}))

vi.mock('#kestrel-admin/composables/useContentLocales', () => ({
  useContentLocales: () => ({
    locales: { value: site.locales },
    primary: { value: '' },
    prefixPrimary: { value: false },
  }),
}))

type Entry = BatchDeleteReport['blocked'][number]

const entry = (id: string, reasons: Partial<Entry> = {}): Entry => ({
  id,
  links: [],
  children: [],
  mounts: [],
  other: false,
  others: [],
  ...reasons,
})

function reportOf(overrides: Partial<BatchDeleteReport>): BatchDeleteReport {
  return {
    count: 1,
    blocked: [],
    broken: [],
    unknown: [],
    undecided: false,
    checked: true,
    verifiable: true,
    order: [],
    ...overrides,
  }
}

const linked = (id: string, ...links: Entry['links']) => entry(id, { links })
const mounted = (id: string) => entry(id, { mounts: [{ collection: 'blog', type: 'settings' }] })
const link = (id: string, type = 'pages') => ({ type, id, fields: ['body'] })

const titleShown = () => document.body.querySelector('.ui-dialog__title')?.textContent
const buttonsShown = () =>
  Array.from(document.body.querySelectorAll('.ui-dialog__footer button')).map((b) => b.textContent?.trim())

describe('CollectionDeleteDialog', () => {
  const offlineText = (n: number) =>
    (n === 1 ? en['list.offline_one'] : en['list.offline_other']).replace('{n}', String(n))

  const render = async (props: Record<string, unknown>) => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({}), ...props },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    return document.body.textContent ?? ''
  }
  const translation = { locale: 'de', others: ['en'], defaultLocale: 'de' }

  it('keeps the sentence to the delete of all languages without a publishing step too', async () => {
    await render({
      report: reportOf({ offline: 1, offlineLocales: ['en'], shownLive: false }),
      translation,
      canDeleteAll: true,
    })

    const [only, all] = [...document.body.querySelectorAll('.collection-delete__choice')]
    expect(all?.textContent).toContain('(EN)')
    expect(only?.querySelector('.ui-alert')).toBeNull()
  })

  it('says of the translation button that the language goes offline when it is live', async () => {
    await render({
      report: reportOf({ offline: 1, offlineLocales: [], shownLive: true }),
      translation,
      canDeleteAll: true,
    })

    const [only] = [...document.body.querySelectorAll('.collection-delete__choice')]
    expect(only?.textContent).toContain(en['list.offlineTranslation'].replace('{locale}', 'DE'))
  })

  describe('of an entry with a working copy', () => {
    const facts = { chosen: 1, elsewhere: 0, copies: 1, copiesUnknown: 0, inTab: false }
    const withTrash = () => {
      site.trash = true
      onTestFinished(() => {
        site.trash = false
      })
    }
    const said = (key: 'list.copies.trashTranslation' | 'list.copiesLostTranslation') =>
      en[key].replace('{locale}', 'DE')
    const choices = () => [...document.body.querySelectorAll('.collection-delete__choice')]

    it('says what happens to it', async () => {
      expect(await render({ report: reportOf({ copies: 1 }), facts })).toContain(en['list.copiesLost_single'])
      withTrash()
      expect(await render({ collection: 'pages', report: reportOf({ copies: 1 }), facts })).toContain(
        en['list.copies.trash_single'],
      )
    })

    it('warns of the loss beside the button it belongs to where the entry has several languages', async () => {
      await render({ report: reportOf({ copies: 1, shownCopy: true }), facts, translation })
      const [only, all] = choices()
      expect(only?.querySelector('.ui-alert--warning')?.textContent).toBe(said('list.copiesLostTranslation'))
      expect(all?.querySelector('.ui-alert--warning')?.textContent).toBe(en['list.copiesLost_single'])
      expect(document.body.querySelectorAll('.ui-alert--warning')).toHaveLength(2)
    })

    it('says beside each button what comes back from the trash', async () => {
      withTrash()
      await render({ collection: 'pages', report: reportOf({ copies: 1, shownCopy: true }), facts, translation })
      const [only, all] = choices()
      expect(only?.textContent).toContain(said('list.copies.trashTranslation'))
      expect(all?.textContent).toContain(en['list.copies.trash_single'])
      expect(document.body.textContent?.split(en['list.copies.trash_single'])).toHaveLength(2)
    })

    it('leaves the button of the translation without a word where only another language has one', async () => {
      withTrash()
      await render({ collection: 'pages', report: reportOf({ copies: 1, shownCopy: false }), facts, translation })
      const [only, all] = choices()
      expect(only?.textContent).toBe(en['list.deleteTranslationOnly'].replace('{locale}', 'DE'))
      expect(all?.textContent).toContain(en['list.copies.trash_single'])
    })

    it('says it of the translation alone where the entry itself cannot go', async () => {
      withTrash()
      await render({
        collection: 'pages',
        report: reportOf({ copies: 0, shownCopy: true, blocked: [linked('a', link('p1'))] }),
        facts: { ...facts, copies: 0 },
        translation,
      })
      const [only, all] = choices()
      expect(only?.textContent).toContain(said('list.copies.trashTranslation'))
      expect(all?.textContent).not.toContain(en['list.copies.trash_single'])
    })

    it('says once that it is not known', async () => {
      withTrash()
      const text = await render({
        collection: 'pages',
        report: reportOf({ copies: 0, copiesUnknown: 1, shownCopy: false }),
        facts: { ...facts, copies: 0, copiesUnknown: 1 },
        translation,
      })
      expect(text.split(en['list.copiesUnknown_single'])).toHaveLength(2)
      expect(choices()).toEqual([])
    })
  })

  it('speaks of no other languages where the site has one only', async () => {
    Object.assign(site, { locales: ['de'], trash: true })
    onTestFinished(() => {
      Object.assign(site, { locales: [], trash: false })
    })

    expect(await render({ collection: 'pages', report: reportOf({}) })).toContain(en['list.trashSummaryOnly'])
  })

  it.each([
    [
      'one named entry',
      { name: 'Start', report: reportOf({ count: 1 }) },
      en['list.deleteTitleNamed'].replace('{name}', 'Start'),
    ],
    ['one entry without a name', { report: reportOf({ count: 1 }) }, en['list.deleteTitleOne']],
    [
      'several entries',
      { name: 'Start', report: reportOf({ count: 3 }) },
      en['list.deleteTitleMany'].replace('{n}', '3'),
    ],
    ['a delete still being checked', { report: null }, en['list.deleteTitlePending']],
  ])('asks in the title about %s', async (_case, props, title) => {
    await render(props)

    expect(title.endsWith('?')).toBe(true)
    expect(document.body.querySelector('[role="dialog"] h2')?.textContent?.trim()).toBe(title)
  })

  it('speaks of the one entry without a number', async () => {
    expect(await render({ report: reportOf({ count: 1, offline: 1 }) })).toContain(en['list.offline_single'])
  })

  it('says an unknown state of the one entry without a number', async () => {
    expect(await render({ report: reportOf({ count: 1, unknownState: 1 }) })).toContain(en['list.stateUnknown_single'])
  })

  it('says that the only language that is there cannot go alone while others are begun, and that they go with the entry', async () => {
    const text = await render({
      translation: { locale: 'de', others: [], begun: ['en', 'fr'], defaultLocale: 'de' },
      collection: 'pages',
      report: reportOf({}),
    })

    expect(text).toContain(en['list.deleteOnlyPresentNote'].replaceAll('{locale}', 'DE').replace('{locales}', 'EN, FR'))
    expect(text).not.toContain(en['list.deleteLastTranslationNote'])
    expect(text).not.toContain(en['list.deleteTranslationOnly'].replace('{locale}', 'DE'))
  })

  it('counts and names a begun language with the ones deleted with the whole entry', async () => {
    const text = await render({
      translation: { locale: 'de', others: ['fr'], begun: ['en'], defaultLocale: 'de' },
      collection: 'pages',
      report: reportOf({}),
      canDeleteAll: true,
    })

    expect(text).toContain(en['list.deleteTranslationIntro'].replace('{locale}', 'DE').replace('{n}', '3'))
    expect(text).toContain(en['list.deleteAllLocales'].replace('{locales}', 'DE, FR, EN'))
  })

  it.each([
    ['en', en, /in every language (it|they) ha|Either way it moves/],
    ['de', de, /vorhandenen Sprachen|kommt er in den Papierkorb/],
  ] as const)('words the trash texts in %s so that begun languages are not left out', (_name, catalog, narrow) => {
    for (const key of ['list.trashSummary', 'list.trashSummaryPlural', 'list.trashTranslationIntro'] as const)
      expect(catalog[key]).not.toMatch(narrow)
    expect(catalog['list.deleteOnlyPresentNote'].match(/\{locale\}/g)).toHaveLength(2)
  })

  it('keeps the note about the only translation plain and speaks of no translations after it', async () => {
    site.trash = true
    onTestFinished(() => {
      site.trash = false
    })
    const text = await render({
      translation: { locale: 'de', others: [], defaultLocale: 'de' },
      collection: 'pages',
      report: reportOf({ offline: 1 }),
    })
    const note = [...document.body.querySelectorAll('.ui-dialog__body p')].find(
      (p) => p.textContent === en['list.deleteLastTranslationNote'],
    )

    expect(note?.closest('.ui-alert')).toBeNull()
    expect(text).toContain(en['list.trashSummaryOnly'])
    expect(text).not.toContain(en['list.trashSummary'])
  })

  it.each([1, 2])('says that %i published entries are no longer reachable afterwards', async (offline) => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ count: 3, offline }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).toContain(offlineText(offline))
  })

  it('names the entries whose state could not be read instead of counting them', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ count: 2, offline: 0, unknownState: 1 }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).toContain(en['list.stateUnknown_one'].replace('{n}', '1'))
    expect(document.body.textContent).not.toContain('no longer publicly reachable')
  })

  it('says what holds for all before the reasons of the single entries', async () => {
    const facts = { chosen: 30, elsewhere: 0, inTab: true }
    const text = await render({
      report: reportOf({ count: 25, blocked: [linked('a', link('x'))], checked: false, unverified: 20 }),
      facts,
      leftOut: [{ id: 'z', name: 'Unknown entry' }],
    })
    const at = [
      'The references of 20 entries could not be checked.',
      en['list.runsInTab'],
      'Unknown entry',
      'One of the 30 selected entries cannot be deleted and stays.',
    ].map((part) => text.indexOf(part))
    expect(at).not.toContain(-1)
    expect(at).toEqual([...at].sort((a, b) => a - b))
  })

  it('says nothing about the public site when no published entry is deleted', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ count: 3, offline: 0 }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).not.toContain('publicly reachable')
  })

  it('says it next to the delete of all languages when one language can also go on its own', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: {
        open: true,
        workflow: true,
        report: reportOf({ offline: 1 }),
        translation: { locale: 'en', others: ['de'], defaultLocale: 'de' },
        canDeleteAll: true,
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    const [only, all] = [...document.body.querySelectorAll('.collection-delete__choice')]
    expect(all?.textContent).toContain(en['list.offline_single'])
    expect(only?.textContent).not.toContain(en['list.offline_single'])
  })

  it('warns about unverified references only when the collection has a referrers route', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ checked: false, verifiable: true }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).toContain(en['list.deleteRefsUnverified'])
  })

  it('skips the reference check for a collection without a referrers route', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ checked: false, verifiable: false }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).not.toContain(en['list.deleteRefsUnverified'])
  })

  it('reports unverified references when the referrers route fails', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ checked: false, verifiable: true }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).toContain(en['list.deleteRefsUnverified'])
  })

  it('shows no warning once the references were checked', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ checked: true, verifiable: true }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).not.toContain(en['list.deleteRefsUnverified'])
  })

  it('names the one entry it deletes in its title and question, and speaks of it in the singular', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, name: 'Kontakt', report: reportOf({}) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    const dialog = document.body.querySelector('[role="dialog"]')
    expect(dialog?.querySelector('h2')?.textContent).toBe(en['list.deleteTitleNamed'].replace('{name}', 'Kontakt'))
    expect(dialog?.querySelector('.ui-dialog__body p')?.textContent).toBe(en['list.deleteSummaryIrreversible'])
  })

  it('refuses up front when every entry is referenced, with the referrers under one heading and only a close button', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, name: 'Kontakt', report: reportOf({ blocked: [linked('a', link('p1'))] }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const text = document.body.textContent ?? ''
    expect(document.body.querySelector('.ui-dialog__title')?.textContent).toBe(
      en['list.deleteBlockedTitleNamed'].replace('{name}', 'Kontakt'),
    )
    expect(text).toContain(en['list.deleteReasonLink.fix'])
    expect(text).toContain(en['list.deleteReasonLink_one'].replace('{n}', '1'))
    expect(text).not.toContain(en['list.deleteSummaryIrreversible'])
    expect(
      Array.from(document.body.querySelectorAll('.ui-dialog__footer button')).map((b) => b.textContent?.trim()),
    ).toEqual([en['list.close']])
  })

  it('keeps the translation-only delete option when the whole record cannot be deleted', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: {
        open: true,
        report: reportOf({}),
        translation: { locale: 'en', others: ['de'], defaultLocale: 'en' },
        canDeleteAll: false,
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).toContain(en['list.deleteTranslationOnly'].replace('{locale}', 'EN'))
    expect(document.body.textContent).not.toContain(en['list.deleteAllLocales'].replace('{locales}', 'EN, DE'))
  })

  it('states what each way of deleting a translation costs next to its own button when the collection has a workflow', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: {
        open: true,
        workflow: true,
        report: reportOf({}),
        translation: { locale: 'en', others: ['de'], defaultLocale: 'de' },
        canDeleteAll: true,
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    const choices = [...document.body.querySelectorAll('.collection-delete__choice')]
    expect(
      choices.map((choice) => [
        choice.querySelector('button')?.textContent?.trim(),
        choice.querySelector('p')?.textContent,
      ]),
    ).toEqual([
      [en['list.deleteTranslationOnly'].replace('{locale}', 'EN'), en['list.deleteWorkflowTranslation']],
      [en['list.deleteAllLocales'].replace('{locales}', 'EN, DE'), en['list.deleteWorkflowAll']],
    ])
    expect(
      Array.from(document.body.querySelectorAll('.ui-dialog__footer button')).map((b) => b.textContent?.trim()),
    ).toEqual([en['common.cancel']])
  })

  it.each(['pages', 'blog'])(
    'says deleting the only translation of a record of %s removes the entry',
    async (collection) => {
      const wrapper = await mountSuspended(CollectionDeleteDialog, {
        props: {
          open: true,
          collection,
          report: reportOf({}),
          translation: { locale: 'en', others: [], defaultLocale: 'en' },
        },
        attachTo: document.body,
      })
      onTestFinished(() => wrapper.unmount())

      expect(document.body.textContent).toContain(en['list.deleteLastTranslationNote'])
    },
  )

  it('keeps one gap between every part of the confirmation, the presence note included', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: {
        open: true,
        collection: 'blog',
        present: ['Ada'],
        report: reportOf({ checked: false, verifiable: true }),
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    const stack = document.body.querySelector('.ui-dialog__body > .ui-dialog__stack')
    expect(stack?.firstElementChild?.textContent).toContain('Also being edited by Ada.')
    expect(stack?.querySelector('.ui-alert:not(.presence-note)')?.textContent).toContain(
      en['list.deleteRefsUnverified'],
    )
  })

  it('still offers deleting all locales when the whole record can be deleted', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: {
        open: true,
        report: reportOf({}),
        translation: { locale: 'en', others: ['de'], defaultLocale: 'en' },
        canDeleteAll: true,
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).toContain(en['list.deleteTranslationOnly'].replace('{locale}', 'EN'))
    expect(document.body.textContent).toContain(en['list.deleteAllLocales'].replace('{locales}', 'EN, DE'))
  })

  it('shows the sign-in notice instead of the unverified warning and blocks deleting while the session is expired', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: {
        open: true,
        report: reportOf({ checked: false, verifiable: true, sessionExpired: true }),
        error: 'Delete failed',
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.textContent).toContain(en['error.sessionExpired'])
    expect(document.body.textContent).not.toContain(en['list.deleteRefsUnverified'])
    expect(document.body.textContent).not.toContain('Delete failed')
    const link = document.body.querySelector<HTMLAnchorElement>('.session-notice a')
    expect(link?.getAttribute('href')).toBe('/admin/login')
    expect(link?.getAttribute('target')).toBe('_blank')
    expect(link?.getAttribute('rel')).toBe('noopener')
    const deleteButton = [...document.body.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === en['common.delete'],
    )
    expect(deleteButton?.disabled).toBe(true)
  })

  it('asks for a new check at most once in a short while when the window is focused again while the session is expired, and not otherwise', async () => {
    const expired = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({}), sessionExpired: true },
      attachTo: document.body,
    })
    window.dispatchEvent(new Event('focus'))
    window.dispatchEvent(new Event('focus'))
    expect(expired.emitted('recheck')).toHaveLength(1)
    expired.unmount()

    const signedIn = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({}) },
      attachTo: document.body,
    })
    onTestFinished(() => signedIn.unmount())
    window.dispatchEvent(new Event('focus'))
    expect(signedIn.emitted('recheck')).toBeUndefined()
  })

  it('checks again on return once the short while is over, on focus and when the tab shows', async () => {
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({}), sessionExpired: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(4999)
    window.dispatchEvent(new Event('focus'))
    expect(wrapper.emitted('recheck')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    window.dispatchEvent(new Event('focus'))
    expect(wrapper.emitted('recheck')).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(5000)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(wrapper.emitted('recheck')).toHaveLength(3)
  })

  it('shows the pages that use the records as link chips, with the rest counted, and no bare list', async () => {
    const references = Array.from({ length: 7 }, (_, i) => ({ type: 'pages', id: `p${i}`, fields: ['hero'] }))
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ broken: references }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    const warn = document.body.querySelector('.delete-reasons')
    expect(warn?.classList.contains('ui-alert--warning')).toBe(true)
    const chips = Array.from(warn?.querySelectorAll('a.ui-reference-list__chip') ?? [])
    expect(chips).toHaveLength(5)
    await vi.waitFor(() =>
      expect(warn?.querySelector('a.ui-reference-list__chip')?.getAttribute('href')).toBe('/admin/pages/p0'),
    )
    expect(warn?.querySelector('.ui-reference-list__more')?.textContent).toBe(
      en['refs.referencedByMore'].replace('{n}', '2'),
    )
    expect(warn?.querySelectorAll('ul')).toHaveLength(1)
    const deleteButton = [...document.body.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === en['common.delete'],
    )
    expect(deleteButton?.disabled).toBe(false)
  })

  it('counts the pages that link to several records and lists them on request', async () => {
    const references = Array.from({ length: 7 }, (_, i) => ({ type: 'pages', id: `p${i}`, fields: ['hero'] }))
    await render({ report: reportOf({ count: 3, broken: [...references, ...references] }) })

    const warn = document.body.querySelector('.delete-reasons')
    expect(warn?.querySelector('.ui-message-lines__message')?.textContent.trim()).toBe(
      `7 entries refer to what is deleted. ${en['list.deleteUsedEffect']}`,
    )
    expect(warn?.querySelectorAll('a')).toHaveLength(0)
    warn?.querySelector('details')?.setAttribute('open', '')
    await expect.poll(() => warn?.querySelectorAll('a').length).toBe(7)
  })

  it('says of one refused record which pages use it, without a delete button', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: {
        open: true,
        report: reportOf({}),
        error: 'Delete failed (HTTP 409)',
        collection: 'pages',
        conflicts: [{ id: 'b', refs: [link('p2'), link('p3')] }],
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    const body = document.body
    expect(body.querySelector('.ui-dialog__title')?.textContent).toBe(en['list.deleteRefusedTitle'])
    expect(body.querySelector('.ui-alert--warning')?.textContent).toContain(en['list.deleteRefused'])
    expect(body.querySelectorAll('.collection-refused__row a')).toHaveLength(2)
    const buttons = Array.from(body.querySelectorAll('.ui-dialog__footer button')).map((b) => b.textContent?.trim())
    expect(buttons).toEqual([en['list.close']])
    expect(body.textContent).not.toContain('HTTP 409')
    expect(body.textContent).not.toContain(en['common.delete'] + '?')
  })

  it('turns into the result of a run over several, each record with its reason and pages, and retries those that can go through', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: {
        open: true,
        report: reportOf({ count: 5 }),
        collection: 'pages',
        done: 3,
        failures: [
          {
            id: 'a',
            name: 'Harbour',
            to: '/admin/pages/a',
            reason: { message: 'Other entries refer to it.' },
            triable: false,
            refs: [link('p1')],
          },
          { id: 'b', name: 'Quay', to: '/admin/pages/b', reason: { message: 'The server was busy.' }, triable: true },
        ],
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    const body = document.body
    expect(body.querySelector('.ui-dialog__title')?.textContent).toBe('Delete: 2 of 5 with errors')
    expect(body.querySelector('.ui-dialog__content .ui-live-status')?.textContent).toBe('3 deleted, 2 with errors.')
    const rows = Array.from(body.querySelectorAll('.bulk-result__row'))
    expect(rows.map((row) => row.querySelector('a')?.getAttribute('href'))).toEqual([
      '/admin/pages/b',
      '/admin/pages/a',
    ])
    expect(Array.from(rows[1]?.querySelectorAll('a') ?? []).map((a) => a.getAttribute('href'))).toEqual([
      '/admin/pages/a',
      '/admin/pages/p1',
    ])
    const buttons = Array.from(body.querySelectorAll<HTMLButtonElement>('.ui-dialog__footer button'))
    expect(buttons.map((b) => b.textContent?.trim())).toEqual([en['list.close'], en['common.retry']])
    buttons[1]?.click()
    expect(wrapper.emitted('confirm')).toHaveLength(1)
  })

  it('titles the dialog as blocked and offers only the close button when a mount blocks the page', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ blocked: [mounted('a')] }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const text = document.body.textContent ?? ''
    expect(text).toContain(en['list.deleteReasonMount'].replace('{names}', 'Blog'))
    expect(text).not.toContain(en['list.deleteSummary'])
    expect(text).toContain(en['list.deleteBlockedTitle'])
    expect(text).toContain(en['field.mounts.label'])
    expect(
      Array.from(document.body.querySelectorAll('.ui-dialog__footer button')).map((b) => b.textContent?.trim()),
    ).toEqual([en['list.close']])
  })

  it('says how many of a batch it deletes when others refer to the rest', async () => {
    const blocked = [linked('a', link('p1'))]
    const some = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ count: 3, blocked }) },
      attachTo: document.body,
    })
    onTestFinished(() => some.unmount())
    expect(titleShown()).toBe('Delete 2 entries?')
    expect(buttonsShown()).toEqual([en['common.cancel'], 'Delete 2 entries'])
    some.unmount()

    const one = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ count: 2, blocked }) },
      attachTo: document.body,
    })
    onTestFinished(() => one.unmount())
    expect(titleShown()).toBe('Delete 1 entry?')
  })

  it('does not promise a broken link for unchecked references, for one entry or several', async () => {
    const one = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ checked: false }) },
      attachTo: document.body,
    })
    onTestFinished(() => one.unmount())
    expect(document.body.textContent).toContain(en['list.deleteRefsUnverified'])
    expect(document.body.textContent).not.toContain('broken link')
    one.unmount()

    const many = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ checked: false, count: 2 }) },
      attachTo: document.body,
    })
    onTestFinished(() => many.unmount())
    expect(document.body.textContent).toContain('The references of 2 entries could not be checked.')
    many.unmount()

    await render({ report: reportOf({ checked: false, count: 500, unverified: 300 }) })
    expect(document.body.textContent).toContain('The references of 300 entries could not be checked.')
    expect(document.body.textContent).toContain(`Fix: ${en['list.deleteRefsUnverified.fix']}`)
  })

  it('names how many pages of a batch a mount blocks', async () => {
    const one = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, collection: 'pages', report: reportOf({ count: 2, blocked: [mounted('a')] }) },
      attachTo: document.body,
    })
    onTestFinished(() => one.unmount())
    expect(document.body.textContent).toContain('One of the 2 selected entries cannot be deleted and stays.')
    expect(document.body.textContent).toContain(en['list.deleteReasonMount'].replace('{names}', 'Blog'))
    expect(titleShown()).toBe('Delete 1 entry?')
    one.unmount()

    const many = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, collection: 'pages', report: reportOf({ count: 2, blocked: [mounted('a'), mounted('b')] }) },
      attachTo: document.body,
    })
    onTestFinished(() => many.unmount())
    expect(document.body.textContent).toContain(en['list.deleteBlockedAll'].replace('{n}', '2'))
    expect(document.body.querySelectorAll('.delete-reasons__entry')).toHaveLength(2)
  })

  it('does not ask to scroll to entries that all show', async () => {
    const top = vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(500)
    onTestFinished(() => top.mockRestore())
    await render({ collection: 'pages', report: reportOf({ count: 2, blocked: [mounted('a'), mounted('b')] }) })
    expect(document.body.querySelectorAll('.delete-reasons__entry')).toHaveLength(2)
    expect(document.body.querySelector('.delete-reasons__more')).toBeNull()
  })

  it('gives each blocked entry its own row with its own reasons, also when none can go', async () => {
    const blocked = [linked('a', link('p1')), entry('b', { children: [link('c1')] })]
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, collection: 'pages', report: reportOf({ count: 2, blocked }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const rows = [...document.body.querySelectorAll('.delete-reasons__entry')]
    expect(
      rows.map((row) =>
        [...row.querySelectorAll('.delete-reasons__section')].map((section) => section.getAttribute('data-reason')),
      ),
    ).toEqual([['link'], ['child']])
    expect(rows.map((row) => row.querySelector('.delete-reasons__section a')?.getAttribute('href'))).toEqual([
      '/admin/pages/p1',
      '/admin/pages/c1',
    ])
  })

  it('keeps the delete button and names every reason when only some pages are blocked', async () => {
    const blocked = [mounted('a'), entry('b', { links: [link('p1')], children: [link('c1')] })]
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, collection: 'pages', report: reportOf({ count: 3, blocked }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const sections = [...document.body.querySelectorAll('.delete-reasons__section')].map((section) =>
      section.getAttribute('data-reason'),
    )
    expect(sections).toEqual(['mount', 'link', 'child'])
    expect(document.body.textContent).toContain('2 of the 3 selected entries cannot be deleted and stay.')
    expect(buttonsShown()).toContain(en['common.delete'])
  })

  it('announces the lead sentence alone, with the lists outside the alert', async () => {
    const blocked = [linked('a', link('p1')), linked('b', link('p2'))]
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, collection: 'pages', report: reportOf({ count: 2, blocked }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const alerts = [...document.body.querySelectorAll('.ui-dialog__content [role="alert"]')]
    expect(alerts.map((alert) => alert.textContent?.trim())).toEqual([en['list.deleteBlockedAll'].replace('{n}', '2')])
  })

  it.each([
    [1, '1 entry refers to it.', '1 subpage.'],
    [7, '7 entries refer to it.', '7 subpages.'],
  ] as const)(
    'names %i entries in the way between the cause and the fix, and announces only the cause with their number',
    async (n, links, children) => {
      const refs = Array.from({ length: n }, (_, i) => link(`p${i}`))
      await render({
        collection: 'pages',
        report: reportOf({ blocked: [entry('a', { links: [...refs, ...refs], children: refs })] }),
      })

      const alerts = [...document.body.querySelectorAll('.ui-dialog__content [role="alert"]')]
      expect(alerts.map((alert) => alert.textContent?.trim())).toEqual([links, `The entry has ${children}`])
      for (const [reason, fix] of [
        ['link', en['list.deleteReasonLink.fix']],
        ['child', en['list.deleteReasonChild.fix']],
      ] as const) {
        const section = document.body.querySelector(`[data-reason="${reason}"]`)
        const parts = [
          section?.querySelector('[role="alert"]'),
          section?.querySelector('.ui-reference-list'),
          section?.querySelector('.fix-line'),
        ]
        expect(
          parts.map(
            (part, i) =>
              i === 0 ||
              Boolean(
                (parts[i - 1]?.compareDocumentPosition(part ?? document.body) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING,
              ),
          ),
        ).toEqual([true, true, true])
        expect(section?.querySelectorAll('a')).toHaveLength(Math.min(n, 5))
        expect(section?.querySelector('.fix-line')?.textContent).toContain(fix)
      }
    },
  )

  it('lists the entries in the way of a delete the server refused between the cause and the fix, and announces only the cause', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: {
        open: true,
        report: reportOf({}),
        collection: 'pages',
        conflicts: [{ id: 'b', refs: [link('p2'), link('p3')] }],
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    const alert = document.body.querySelector('.ui-alert--warning')
    expect(
      [...(alert?.querySelectorAll('.ui-message-lines__message, .collection-refused, .fix-line') ?? [])].map((part) =>
        [...part.classList].at(-1),
      ),
    ).toEqual(['ui-message-lines__message', 'collection-refused', 'fix-line'])
    expect(
      [...document.body.querySelectorAll('.ui-dialog__content [role="alert"]')].map((region) =>
        region.textContent?.trim(),
      ),
    ).toEqual([en['list.deleteRefused']])
  })

  it('words the refusal of one page with a mount and another referrer in the singular', async () => {
    const mount = { type: 'settings', id: 'singleton', fields: ['mounts.blog'] }
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: {
        open: true,
        report: reportOf({}),
        collection: 'pages',
        conflicts: [{ id: 'a', refs: [mount, link('p1')] }],
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const text = document.body.querySelector('.ui-alert--warning')?.textContent ?? ''
    expect(text).toContain(en['list.deleteRefusedMountedAlso'])
  })

  it('names the blocked entry in the title, as it does a deletable one', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, name: 'Kontakt', report: reportOf({ blocked: [linked('a', link('p1'))] }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    expect(document.body.querySelector('.ui-dialog__title')?.textContent).toBe(
      en['list.deleteBlockedTitleNamed'].replace('{name}', 'Kontakt'),
    )
  })

  it('does not say that deleting the only translation removes a blocked entry', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: {
        open: true,
        collection: 'pages',
        report: reportOf({ blocked: [linked('a', link('p1'))] }),
        translation: { locale: 'en', others: [], defaultLocale: 'en' },
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    expect(document.body.textContent).not.toContain(en['list.deleteLastTranslationNote'])
  })

  it.each([
    [1, 'Delete 1 entry?', 'list.deleteUndecided'],
    [3, 'Delete up to 3 entries?', 'list.deleteUndecidedPlural'],
  ] as const)(
    'promises no number and says it is undecided without a refusal answer for %i',
    async (count, title, caution) => {
      const wrapper = await mountSuspended(CollectionDeleteDialog, {
        props: { open: true, report: reportOf({ count, undecided: true }) },
        attachTo: document.body,
      })
      onTestFinished(() => wrapper.unmount())
      expect(titleShown()).toBe(title)
      expect(document.body.textContent).toContain(en[caution])
    },
  )

  it('says of the one entry that is left of several that its delete is undecided', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ count: 2, undecided: true, blocked: [linked('a', link('n', 'news'))] }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    expect(titleShown()).toBe('Delete at most 1 entry?')
    expect(document.body.textContent).toContain(en['list.deleteUndecided'])
    expect(document.body.textContent).not.toContain(en['list.deleteUndecidedPlural'])
  })

  it('words a reason it does not know generically and blocks', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ blocked: [entry('a', { other: true })] }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    expect(document.body.textContent).toContain(en['list.deleteReasonOther'])
    expect(document.body.querySelector('.ui-dialog__title')?.textContent).toBe(en['list.deleteBlockedTitle'])
  })

  it('names the number of addresses, the limit and the way out where a delete passes the limit', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ blocked: [entry('a', { cascade: { cost: 1200, limit: 1000 } })] }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    expect(document.body.textContent).toContain(
      'The delete affects 1,200 addresses (entries × languages), one step may affect 1,000.',
    )
    expect(document.body.textContent).toContain(en['list.deleteReasonCascade.fix'])
  })

  it.each([
    ['broken', 'list.deleteUsedUnnamed_one'],
    ['unknown', 'list.deleteRefsUndecided_one'],
  ] as const)('keeps the delete button for %s links and says what they mean', async (kind, key) => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ [kind]: [link('p1')] }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    expect(document.body.textContent).toContain(en[key].replace('{n}', '1'))
    expect(
      Array.from(document.body.querySelectorAll('.ui-dialog__footer button')).map((b) => b.textContent?.trim()),
    ).toContain(en['common.delete'])
  })

  it('names the entries that use the one, those nobody may read, and what happens to them', async () => {
    const text = await render({
      name: 'Hafen',
      report: reportOf({ broken: [link('p1')], brokenHidden: 2, consent: new Map([['a', { breakReferences: 3 }]]) }),
    })

    expect(text).toContain(en['list.deleteUsed_other'].replace('{n}', '3').replace('{name}', 'Hafen'))
    expect(text).toContain(en['list.deleteUsedEffect'])
    expect(text).not.toContain(en['list.deleteUsedRestore'])
    expect(text).toContain(en['list.deleteUsedHidden_other'].replace('{n}', '2'))
    expect(buttonsShown()).toContain(en['common.delete'])
  })

  it('names how many of the counted entries are not listed because they lie below it or are mounted there', async () => {
    const text = await render({
      name: 'Hafen',
      report: reportOf({ broken: [link('p1')], brokenHidden: 1, brokenByPlace: 2 }),
    })

    expect(text).toContain('4 entries refer to “Hafen”, 2 of them as subpages or a mount.')
  })

  it('says above the list and as a warning that the number changed, names it there too, and takes the focus off the delete button', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, name: 'Hafen', report: reportOf({ broken: [link('p1')] }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const byLabel = (label: string) =>
      [...document.body.querySelectorAll<HTMLButtonElement>('.ui-dialog__footer button')].find(
        (button) => button.textContent?.trim() === label,
      )
    byLabel(en['common.delete'])?.focus()

    const changed = {
      message: 'Not deleted, because 2 instead of 1 entries refer to it by now.',
      fix: en['list.deleteChanged.fix'],
    }
    await wrapper.setProps({ report: reportOf({ brokenByPlace: 2 }), changed })

    await vi.waitFor(() => expect(document.activeElement).toBe(byLabel(en['common.cancel'])))
    const first = document.body.querySelector('.ui-dialog__stack')?.firstElementChild
    expect(first?.classList.contains('ui-alert--warning')).toBe(true)
    expect(first?.textContent).toContain(changed.message)
    expect(document.body.querySelector('.delete-reasons')?.textContent).toContain(
      en['list.deleteUsedByPlaceOnly_other'].replace('{n}', '2'),
    )

    byLabel(en['common.delete'])?.focus()
    await wrapper.setProps({ changed: { ...changed } })
    await vi.waitFor(() => expect(document.activeElement).toBe(byLabel(en['common.cancel'])))
  })

  it('names which of several entries are in use, each with what uses it', async () => {
    await render({
      nameOf: (id: string) => (id === 'a' ? 'Hafen' : 'Laden'),
      report: reportOf({
        count: 3,
        broken: [link('p1'), link('p2')],
        brokenHidden: 1,
        used: [
          { id: 'a', refs: [link('p1')], hidden: 1 },
          { id: 'b', refs: [link('p2')], hidden: 0 },
        ],
      }),
    })

    const rows = [...document.body.querySelectorAll('.delete-reasons .collection-trash-rows__row')]
    expect(rows.map((row) => row.querySelector('.ui-progress-row__title')?.textContent?.trim())).toEqual([
      'Hafen',
      'Laden',
    ])
    expect(rows.map((row) => row.querySelectorAll('a').length)).toEqual([1, 1])
    expect(rows[0]?.textContent).toContain(en['list.deleteUsedHidden_one'].replace('{n}', '1'))
  })

  it.each(['pages', 'redirects'] as const)(
    'says so where the addresses could not be checked: %s',
    async (addressesUnread) => {
      const text = await render({ report: reportOf({ addressesUnread }) })

      expect(text).toContain(en[`list.deleteAddressesUnread.${addressesUnread}`])
      expect(text).toContain(en['list.deleteRefsUnverified.fix'])
    },
  )

  it('says that restoring repairs the places where there is a trash', async () => {
    site.trash = true
    onTestFinished(() => {
      site.trash = false
    })

    expect(await render({ collection: 'pages', report: reportOf({ broken: [link('p1')] }) })).toContain(
      en['list.deleteUsedRestore'],
    )
  })

  it('names the pages that lose their address, the home page and the redirects that lead nowhere', async () => {
    const text = await render({
      report: reportOf({
        losing: {
          total: 4,
          children: [{ type: 'pages', id: 'c1', fields: [] }],
          mounts: [{ collection: 'blog', type: 'settings' }],
        },
        home: true,
        redirects: ['/alt'],
      }),
    })

    expect(text).toContain(en['list.deleteLosing_other'].replace('{n}', '4'))
    expect(text).toContain(en['list.deleteLosing.fix'])
    expect(text).toContain(en['list.deleteHome'])
    expect(text).toContain('/alt')
    expect(buttonsShown()).toContain(en['common.delete'])
  })

  it('replaces the generic refusal sentence when only mounts refused, and appends to it when other referrers refused too', async () => {
    const mount = { type: 'settings', id: 'singleton', fields: ['mounts.blog'] }
    const only = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({}), collection: 'pages', conflicts: [{ id: 'a', refs: [mount] }] },
      attachTo: document.body,
    })
    onTestFinished(() => only.unmount())
    const alert = document.body.querySelector('.ui-alert--warning')?.textContent ?? ''
    expect(alert).toContain(en['list.deleteRefusedMounted'])
    expect(alert).not.toContain(en['list.deleteRefused'])
    only.unmount()

    const mixed = await mountSuspended(CollectionDeleteDialog, {
      props: {
        open: true,
        report: reportOf({}),
        collection: 'pages',
        conflicts: [{ id: 'a', refs: [mount, link('p1')] }],
      },
      attachTo: document.body,
    })
    onTestFinished(() => mixed.unmount())
    const text = document.body.querySelector('.ui-alert--warning')?.textContent ?? ''
    expect(text).toContain(en['list.deleteRefused'])
    expect(text).toContain(en['list.deleteRefusedMountedAlso'])
  })

  it('shows a refusal as a warning and offers only to close, but keeps delete for any other failure', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({}), error: 'refused', errorTone: 'warning' },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.querySelector('.ui-alert--warning')?.textContent).toContain('refused')
    expect(document.body.querySelector('.ui-dialog__title')?.textContent).toContain(en['list.deleteRefusedTitle'])
    expect(document.body.textContent).not.toContain(en['list.deleteSummary'])
    expect(document.body.querySelector('.ui-dialog__footer')?.textContent).toContain(en['list.close'])
    expect(document.body.querySelector('.ui-dialog__footer')?.textContent).not.toContain(en['common.delete'])

    await wrapper.setProps({ errorTone: null })
    expect(document.body.querySelector('.ui-alert--error')?.textContent).toContain('refused')
    expect(document.body.querySelector('.ui-dialog__footer')?.textContent).toContain(en['common.delete'])
  })

  it('offers the sign-in link when a delete was refused because the session expired', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: {
        open: true,
        report: reportOf({}),
        error: en['error.sessionExpired'],
        errorTone: 'warning',
        sessionExpired: true,
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    expect(document.body.querySelector('.session-notice a')?.getAttribute('href')).toBe('/admin/login')
    expect(document.body.textContent).toContain(en['error.sessionExpired'])
  })

  it.each([undefined, true])(
    'limits a refusal to deleting all languages and disables that, keeping the translation delete (workflow: %s)',
    async (workflow) => {
      const wrapper = await mountSuspended(CollectionDeleteDialog, {
        props: {
          open: true,
          collection: 'pages',
          workflow,
          report: reportOf({ blocked: [linked('a', link('p1'))] }),
          translation: { locale: 'de', others: ['en'], defaultLocale: 'en' },
        },
        attachTo: document.body,
      })
      onTestFinished(() => wrapper.unmount())
      const text = document.body.textContent ?? ''
      expect(text).toContain(en['list.deleteAllBlocked'])
      expect(text).not.toContain('Cannot be deleted')
      const button = (label: string) =>
        [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)
      expect(button(en['list.deleteAllLocales'].replace('{locales}', 'DE, EN'))?.disabled).toBe(true)
      expect(button(en['list.deleteTranslationOnly'].replace('{locale}', 'DE'))?.disabled).toBe(false)
    },
  )

  it('limits the unchecked and the mounted warning to deleting all languages', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: {
        open: true,
        collection: 'pages',
        report: reportOf({ checked: false, blocked: [mounted('a')] }),
        translation: { locale: 'de', others: ['en'], defaultLocale: 'en' },
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const text = document.body.textContent ?? ''
    expect(text).toContain(en['list.deleteAllBlocked'])
    expect(text).toContain(en['list.deleteReasonMount'].replace('{names}', 'Blog'))
    expect(text).toContain(en['list.deleteRefsUnverifiedAll'])
  })

  it('calls the record of the translation dialog an entry in every collection', () => {
    for (const key of [
      'list.deleteAllLocales',
      'list.deleteTranslationIntro',
      'list.deleteLastTranslationNote',
    ] as const) {
      expect(en[key]).not.toMatch(/\bpage\b/i)
      expect(de[key]).not.toMatch(/Seite/)
    }
  })

  it('promises no number while the reference check is incomplete', async () => {
    const several = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ count: 3, checked: false }) },
      attachTo: document.body,
    })
    onTestFinished(() => several.unmount())
    expect(titleShown()).toBe('Delete up to 3 entries?')
    expect(buttonsShown()).toContain('Delete up to 3 entries')
    several.unmount()

    const rest = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ count: 2, checked: false, blocked: [linked('a', link('n', 'news'))] }) },
      attachTo: document.body,
    })
    onTestFinished(() => rest.unmount())
    expect(titleShown()).toBe('Delete at most 1 entry?')
  })

  it('keeps the number where the collection has no reference check at all', async () => {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, report: reportOf({ count: 3, checked: false, verifiable: false }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    expect(titleShown()).toBe('Delete 3 entries?')
  })
})

describe('CollectionDeleteDialog: removing one translation that the server would refuse', () => {
  const translation = { locale: 'de', others: ['en'], defaultLocale: 'en' }
  const refused = [{ reason: 'live', step: 'workflow.guard', type: 'pages', locale: 'de', id: 'a' }]
  const button = (label: string) =>
    Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')).find(
      (b) => b.textContent?.trim() === label,
    )
  const only = en['list.deleteTranslationOnly'].replace('{locale}', 'DE')
  const live = en['translationRefusal.live'].replace('{locale}', 'DE')

  async function opened(props: Record<string, unknown>) {
    const wrapper = await mountSuspended(CollectionDeleteDialog, {
      props: { open: true, collection: 'pages', translation, report: reportOf({}), ...props },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    return wrapper
  }

  it('says why beforehand and offers no translation delete, while the whole entry can still go', async () => {
    await opened({ report: reportOf({ translation: refused }) })

    expect(document.body.textContent).toContain(live)
    expect(document.body.textContent).toContain(
      en['list.translationRefusedIntro'].replace('{locale}', 'DE').replace('{n}', '2'),
    )
    expect(button(only)?.disabled).toBe(true)
    expect(button(en['list.deleteAllLocales'].replace('{locales}', 'DE, EN'))?.disabled).toBe(false)
  })

  it('does not call a language one of several when the answer says it is the only one', async () => {
    await opened({
      report: reportOf({
        translation: [
          { reason: 'lastTranslation', step: 'content.removeTranslation', type: 'pages', locale: 'de', id: 'a' },
        ],
      }),
    })

    expect(document.body.textContent).toContain(en['translationRefusal.lastTranslation'].replace('{locale}', 'DE'))
    expect(document.body.textContent).not.toContain(
      en['list.translationRefusedIntro'].replace('{locale}', 'DE').replace('{n}', '2'),
    )
  })

  it.each([
    ['live', false, 'list.deleteWholeIrreversible'],
    ['lastTranslation', false, 'list.deleteWholeIrreversible'],
    ['live', true, 'list.deleteWholeIrreversible'],
  ] as const)(
    'says that deleting the whole entry is final beside its button, with %s and workflow %s',
    async (reason, workflow, key) => {
      await opened({
        workflow,
        report: reportOf({ translation: [{ reason, step: 's', type: 'pages', locale: 'de', id: 'a' }] }),
      })

      expect(document.body.textContent).toContain(en[key])
    },
  )

  it('says of both that neither can go, the whole entry in all languages', async () => {
    await opened({ report: reportOf({ translation: refused, blocked: [linked('a', link('p1'))] }) })

    expect(document.body.textContent).toContain(en['list.deleteAllBlocked'])
  })

  it('titles the dialog as not deletable when only the translation could have gone', async () => {
    await opened({ name: 'Kontakt', canDeleteAll: false, report: reportOf({ translation: refused }) })

    expect(document.body.querySelector('[role="dialog"] h2')?.textContent).toBe(
      en['list.deleteBlockedTitleNamed'].replace('{name}', 'Kontakt'),
    )
  })

  it('says a reason it does not know once', async () => {
    await opened({
      report: reportOf({ translation: [{ reason: 'somethingNew', step: 's', type: 'pages', locale: 'de' }] }),
    })

    expect(document.body.textContent).toContain(en['translationRefusal.other'].replace('{locale}', 'DE'))
    expect(document.body.textContent).not.toContain(
      en['list.translationRefusedIntro'].replace('{locale}', 'DE').replace('{n}', '2'),
    )
  })

  it('offers only to close when neither the entry nor the translation can go', async () => {
    await opened({ report: reportOf({ translation: refused, blocked: [linked('a', link('p1'))] }) })

    expect(document.body.textContent).toContain(live)
    expect(document.body.textContent).toContain(en['list.deleteAllBlocked'])
    expect(
      Array.from(document.body.querySelectorAll('.ui-dialog__footer button')).map((b) => b.textContent?.trim()),
    ).toEqual([en['list.close']])
  })

  it('offers the translation delete when the answer refuses nothing, whatever the editor knows of the status', async () => {
    await opened({ report: reportOf({ translation: [] }), translationLive: true })

    expect(button(only)?.disabled).toBe(false)
    expect(document.body.textContent).not.toContain(en['list.deleteTranslationLive'])
  })

  it('keeps to what the editor knows while the answer says nothing about the translation', async () => {
    await opened({ translationLive: true })

    expect(button(only)?.disabled).toBe(true)
    expect(document.body.textContent).toContain(en['list.deleteTranslationLive'])
  })

  it('leaves the delete to the server while nothing is known', async () => {
    await opened({})

    expect(button(only)?.disabled).toBe(false)
  })
})
