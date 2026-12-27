import { computed, reactive } from 'vue'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError, getQuery } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type { AdminSchema, DeleteRefusal, ListPage, ReferenceTo } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { clearBulkJobs } from '../composables/useBulkJobs'
import CollectionList from './CollectionList.vue'
import { serveReadablePages } from '../utils/__fixtures__/readable-pages'

const start = (action: string) => ({ method: 'POST' as const, path: `/admin/notes/bulk/${action}` })
const get = (path: string, maxLimit?: number) => ({
  method: 'GET' as const,
  path,
  ...(maxLimit === undefined ? {} : { maxLimit }),
})
const notes: AdminCollection = {
  name: 'notes',
  mode: 'multi',
  translatable: true,
  routed: false,
  published: false,
  hasSlug: false,
  seo: false,
  status: true,
  layoutField: false,
  blocks: { enabled: false },
  editor: 'fields',
  nav: true,
  placement: 'rail',
  fields: {
    title: { type: 'text', required: true, unique: false, localized: true, label: 'Title' },
    status: {
      type: 'select',
      required: true,
      unique: false,
      localized: true,
      label: 'Status',
      options: {
        choices: [
          { value: 'draft', label: 'Draft' },
          { value: 'published', label: 'Live' },
        ],
      },
    },
  },
  fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
  workflow: { field: 'status', draft: 'draft', live: 'published' },
  capabilities: {
    listAll: get('/admin/notes', 200),
    readAny: get('/admin/notes/:id'),
    listWorkingCopies: get('/admin/notes/working-copies', 100),
    referrers: get('/admin/notes/:id/referrers'),
    referrersMany: get('/admin/notes/referrers'),
    trash: get('/admin/notes/trash'),
    peekPresence: get('/admin/notes/presence'),
    update: { method: 'PATCH', path: '/notes/:id' },
    delete: { method: 'DELETE', path: '/notes/:id' },
  },
  bulk: { publish: start('publish'), unpublish: start('unpublish'), delete: start('delete') },
}
const schema = reactive<AdminSchema>({
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  bulkMaxEntries: 1000,
  collections: [notes],
  features: ['bulk'],
  capabilities: { listBulkJobs: get('/admin/bulk-jobs') },
})
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  refresh: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const without = (...verbs: string[]): AdminCollection => ({
  ...notes,
  capabilities: Object.fromEntries(Object.entries(notes.capabilities).filter(([verb]) => !verbs.includes(verb))),
})
const COUNT = 480
const idAt = (n: number) => `n${String(n).padStart(4, '0')}`
const row = (n: number, locale: unknown = 'en') => ({
  id: idAt(n),
  title: `Note ${n}`,
  status: n % 16 === 0 ? 'published' : 'draft',
  updatedAt: 1000 + n,
  ...(n < 5 ? { _workingCopy: true } : {}),
  ...(locale === 'de' ? { title: n < 100 ? null : `Notiz ${n}`, status: n < 100 ? null : 'draft' } : {}),
})
const link = (id: string): ReferenceTo => ({ type: 'pages', id, fields: ['body'] })

describe('what the dialogs of a list say about 480 chosen entries', () => {
  let requests: string[] = []
  let asked: string[][] = []
  let present: Record<string, unknown[]>
  let copies: (locale: unknown) => number[]
  let unknown: (n: number) => boolean
  let refer: (ids: readonly string[]) => {
    referrers: Record<string, ReferenceTo[]>
    refusals: Record<string, DeleteRefusal[]>
  }

  beforeEach(async () => {
    requests = []
    asked = []
    present = {}
    unknown = () => false
    copies = (locale) => (locale === 'en' ? [0, 1, 2, 3, 4] : [])
    refer = (ids) => ({ referrers: {}, refusals: Object.fromEntries(ids.map((id) => [id, []])) })
    schema.collections = [notes]
    schema.locales = { all: ['en'], primary: 'en', prefixPrimary: false }
    await useRouter().replace({ query: {} })
    const serve = (path: string, answer: (query: Record<string, unknown>) => unknown) => {
      onTestFinished(
        registerEndpoint(`/api${path}`, {
          method: 'GET',
          handler: (event) => {
            const query = getQuery(event)
            requests.push(`${path} ${String(query.locale)} ${String(query.offset ?? '')}`)
            return answer(query)
          },
        }),
      )
    }
    const page = (
      all: readonly Record<string, unknown>[],
      { offset, limit }: Record<string, unknown>,
    ): ListPage<unknown> => ({
      items: all.slice(Number(offset ?? 0), Number(offset ?? 0) + Number(limit ?? 25)),
      total: all.length,
    })
    serve('/admin/notes', (query) =>
      page(
        Array.from({ length: COUNT }, (_, n) => ({
          ...row(n, query.locale),
          ...(unknown(n) ? { updatedAt: null } : {}),
        })),
        query,
      ),
    )
    serve('/admin/notes/working-copies', (query) =>
      page(
        copies(query.locale).map((n) => ({ ...row(n), _workingCopy: true })),
        query,
      ),
    )
    serve('/admin/notes/referrers', ({ ids }) => refer(String(ids).split(',')))
    onTestFinished(
      registerEndpoint('/api/admin/notes/presence', {
        method: 'GET',
        handler: (event) => {
          asked.push(String(getQuery(event).ids).split(','))
          return { present }
        },
      }),
    )
  })
  afterEach(() => clearBulkJobs())

  async function chosen(locale = 'en') {
    const wrapper = await mountSuspended(CollectionList, {
      props: { schema: schema.collections[0] ?? notes, locale },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await wrapper.get('tbody tr:nth-child(1) input[type="checkbox"]').setValue(true)
    const press = async (name: string) => {
      await wrapper
        .findAll('[role="toolbar"] button')
        .find((node) => node.text() === name)
        ?.trigger('click')
    }
    await press(`Select all ${COUNT}`)
    await expect.poll(() => wrapper.get('[role="toolbar"] .ui-selection-count').text()).toContain('480 selected')
    if (schema.collections[0]?.capabilities.peekPresence) await expect.poll(() => asked.length).toBe(1)
    requests = []
    const dialog = () => document.querySelector('[role="dialog"]')
    return {
      wrapper,
      ask: async (name: string) => {
        await press(name)
        await expect.poll(() => dialog() !== null, { timeout: 5000 }).toBe(true)
      },
      title: () => dialog()?.querySelector('.ui-dialog__title')?.textContent?.trim(),
      facts: () =>
        [
          ...(dialog()?.querySelectorAll(
            '.selection-facts .ui-info-toggle__title p, .selection-facts .ui-alert__body > p',
          ) ?? []),
        ].map((line) => line.textContent),
      warnings: () =>
        [...(dialog()?.querySelectorAll('.ui-alert--warning .ui-alert__body') ?? [])].map((alert) => alert.textContent),
      details: () =>
        [...(dialog()?.querySelectorAll('.selection-facts .ui-info-toggle__panel p') ?? [])].map(
          (line) => line.textContent,
        ),
      text: () => dialog()?.textContent ?? '',
      buttons: () =>
        [...(dialog()?.querySelectorAll('.ui-dialog__footer button') ?? [])].map((node) => node.textContent?.trim()),
      entries: () => dialog()?.querySelectorAll('.collection-publish__list .ui-reference-list__item').length,
    }
  }

  it('publishing: counts what changes, what is not shown, what stays, the working copies and who has shown entries open', async () => {
    present = { [idAt(1)]: ['Someone'], [idAt(3)]: ['Someone', 'Someone else'], [idAt(16)]: ['Someone'] }
    const { ask, title, facts, details, buttons, entries, text } = await chosen()
    await ask('Publish')

    expect(title()).toBe('Publish 450 entries?')
    expect(buttons()).toEqual(['Cancel', 'Publish 450 entries'])
    expect(facts()).toEqual([
      '427 of the 450 are not on the page shown.',
      '30 are already published and stay as they are.',
      '5 have a working copy; it does not go live.',
      '2 entries shown here are open for others; for 427 this is not asked. What is typed there is kept.',
    ])
    expect(details()).toEqual([
      'Saving in an open entry then says that the entry was published.',
      'A working copy goes live when you open the entry and choose “Publish working copy”.',
      'Entries for which “Publish” is not possible stay as they are and are listed afterwards.',
    ])
    const more = document.querySelector('.selection-facts .ui-info-toggle__button')
    expect([more?.getAttribute('aria-label'), more?.getAttribute('aria-expanded')]).toEqual([
      en['list.factsMore'],
      'false',
    ])
    expect(text()).toContain('Entries with their last change (100 of 450):')
    expect(text()).not.toContain('Someone')
    expect(entries()).toBe(100)
    expect(requests).toEqual([])
    expect(asked.flat().sort()).toEqual(Array.from({ length: 25 }, (_, n) => idAt(n)))
  }, 20_000)

  it('unpublishing: says how many leave the public site, and nothing about working copies', async () => {
    const { ask, title, facts, text } = await chosen()
    await ask('Unpublish')
    expect(title()).toBe('Unpublish 30 entries?')
    expect(text()).toContain('30 entries are no longer publicly reachable afterwards.')
    expect(facts()).toEqual([
      '28 of the 30 are not on the page shown.',
      '450 are not published and stay as they are.',
      'For 28 entries it is not asked whether others have them open. What is typed there is kept.',
    ])
  }, 20_000)

  it('moving to the trash: counts what can go, what cannot and what links to it, with one check of the references', async () => {
    onTestFinished(serveReadablePages(schema, ...Array.from({ length: 12 }, (_, n) => `p-${idAt(n)}`)))
    refer = (ids) => ({
      referrers: Object.fromEntries(
        ids.filter((id) => id < idAt(20)).map((id) => [id, [link(id < idAt(12) ? `p-${id}` : `q-${id}`)]]),
      ),
      refusals: Object.fromEntries(
        ids.map((id) => [
          id,
          id < idAt(12) ? [{ reason: 'reference', step: 'references.guard', type: 'pages', id: `p-${id}` }] : [],
        ]),
      ),
    })
    const { ask, title, facts, buttons, text } = await chosen()
    await ask('Delete')

    expect(title()).toBe('Delete 468 entries?')
    expect(buttons()).toEqual(['Cancel', 'Delete 468 entries'])
    expect(text()).toContain(en['list.trashSummaryPlural'])
    expect(text()).toContain('12 of the 480 selected entries cannot be deleted and stay.')
    expect(text()).toContain('8 entries refer to what is deleted. After deleting, links to it become plain text')
    expect(text()).toContain('29 entries are no longer publicly reachable afterwards.')
    expect(facts()).toEqual([
      '455 of the 468 are not on the page shown.',
      'For 455 entries it is not asked whether others have them open. What is typed there is kept.',
    ])
    expect(requests.filter((path) => path.startsWith('/admin/notes/referrers'))).toHaveLength(3)
    expect(requests.filter((path) => !path.startsWith('/admin/notes/referrers'))).toEqual([
      '/admin/notes/working-copies en 0',
    ])

    const blocked = document.querySelectorAll<HTMLElement>('.delete-reasons__entry')
    expect([...blocked].map((entry) => entry.querySelector('.ui-progress-row__title')?.textContent?.trim())).toEqual(
      Array.from({ length: 12 }, (_, n) => `Note ${n}`),
    )
    expect([...blocked].map((entry) => entry.querySelector('[data-reason="link"] a')?.getAttribute('href'))).toEqual(
      Array.from({ length: 12 }, (_, n) => `/admin/pages/p-${idAt(n)}`),
    )
    expect(document.querySelectorAll('.delete-reasons__entry details')).toHaveLength(0)
  }, 20_000)

  it('deleting for good: says so in the title, and that the working copies of every language go too', async () => {
    schema.collections = [without('trash')]
    schema.locales = { all: ['en', 'de'], primary: 'en', prefixPrimary: false }
    copies = (locale) => (locale === 'de' ? [3, 40, 41] : [0, 1, 2, 3, 4])
    const { ask, title, facts, warnings, buttons, text } = await chosen()
    await ask('Delete')

    expect(title()).toBe('Delete 480 entries?')
    expect(buttons()).toEqual(['Cancel', 'Delete 480 entries'])
    expect(text()).toContain(en['list.deleteSummaryIrreversible'])
    expect(warnings()).toContain('The working copies of 7 entries are deleted too.')
    expect(facts().join(' ')).not.toContain('working cop')
    expect(requests.map((path) => path.split(' ').slice(0, 2).join(' ')).sort()).toEqual([
      ...Array.from({ length: 5 }, () => '/admin/notes de'),
      ...Array.from({ length: 3 }, () => '/admin/notes/referrers undefined'),
      '/admin/notes/working-copies de',
      '/admin/notes/working-copies en',
    ])
  }, 20_000)

  it('deleting for good: counts a working copy that was saved after the list was read, and none that is gone', async () => {
    schema.collections = [without('trash')]
    copies = () => [2, 3, 4, 30, 31, 32, 33]
    const { ask, warnings } = await chosen()
    await ask('Delete')
    expect(warnings()).toContain('The working copies of 7 entries are deleted too.')
  }, 20_000)

  it('names with their number the entries it could not check, and what to do', async () => {
    schema.collections = [without('trash')]
    schema.locales = { all: ['en', 'de'], primary: 'en', prefixPrimary: false }
    const failing = () => {
      throw createError({ statusCode: 500, data: { error: { message: 'failed', code: 'INTERNAL' } } })
    }
    copies = failing
    refer = (ids) =>
      ids.includes(idAt(200)) ? failing() : { referrers: {}, refusals: Object.fromEntries(ids.map((id) => [id, []])) }
    const { ask, title, warnings, buttons, text } = await chosen()
    await ask('Delete')

    expect(title()).toBe('Delete up to 480 entries?')
    expect(buttons()).toEqual(['Cancel', 'Delete up to 480 entries'])
    expect(text()).toContain('The references of 280 entries could not be checked.')
    expect(text()).toContain(`Fix: ${en['list.deleteRefsUnverified.fix']}`)
    expect(text().indexOf('could not be checked')).toBeLessThan(text().indexOf('not on the page shown'))
    expect(warnings()).toContain(
      `The working copies of 5 entries are deleted too.The working copies could not all be read. For 475 entries it is not known whether one is deleted too.Fix: ${en['list.deleteRefsUnverified.fix']}`,
    )
  }, 20_000)

  it('deleting: finds what is public only in a language the list does not show', async () => {
    schema.locales = { all: ['de', 'en'], primary: 'de', prefixPrimary: false }
    const { ask, text } = await chosen('de')
    await ask('Delete')
    expect(text()).toContain('30 entries are no longer publicly reachable afterwards (EN).')
    expect(text()).not.toContain('not known whether')
    expect(requests.filter((path) => path.startsWith('/admin/notes '))).toHaveLength(10)
  }, 20_000)

  it('without marks of who has an entry open, says only what happens to their input', async () => {
    schema.collections = [without('peekPresence')]
    const { ask, facts } = await chosen()
    await ask('Publish')
    expect(facts()).toContain('What is typed in open entries is kept.')
    expect(facts().join(' ')).not.toContain('not asked')
    expect(asked).toEqual([])
  }, 20_000)

  it('one entry the page does not show: asks, and says that it is not shown', async () => {
    const wrapper = await mountSuspended(CollectionList, {
      props: { schema: notes, locale: 'en' },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await wrapper.get('tbody tr:nth-child(2) input[type="checkbox"]').setValue(true)
    await wrapper.findAll('.list__pager button')[1]?.trigger('click')
    await expect
      .poll(() => wrapper.get('[role="toolbar"] .ui-selection-count').text())
      .toBe('1 selected, not on this page')
    const changed = vi.fn(() => ({}))
    onTestFinished(registerEndpoint(`/api/notes/${idAt(1)}`, { method: 'PATCH', handler: changed }))
    await wrapper
      .findAll('[role="toolbar"] button')
      .find((node) => node.text() === 'Publish')
      ?.trigger('click')
    await expect.poll(() => document.querySelector('.ui-dialog__title')?.textContent?.trim()).toBe('Publish “Note 1”?')
    expect(changed).not.toHaveBeenCalled()
    expect(
      [...document.querySelectorAll('.selection-facts .ui-info-toggle__title p')].map((line) => line.textContent),
    ).toEqual([
      'The entry is not on the page shown.',
      'The entry has a working copy; it does not go live.',
      'It is not asked whether others have the entry open. What is typed there is kept.',
    ])
    expect([...document.querySelectorAll('.ui-dialog__footer button')].map((node) => node.textContent?.trim())).toEqual(
      ['Cancel', 'Publish'],
    )
  }, 20_000)

  it('where nothing changes: says why, and how a working copy goes live', async () => {
    const wrapper = await mountSuspended(CollectionList, {
      props: { schema: notes, locale: 'en' },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await wrapper.get('tbody tr:nth-child(1) input[type="checkbox"]').setValue(true)
    await wrapper
      .findAll('[role="toolbar"] button')
      .find((node) => node.text() === 'Publish')
      ?.trigger('click')
    await expect.poll(() => document.querySelector('.ui-dialog__title')?.textContent?.trim()).toBe('Nothing to publish')
    expect([...document.querySelectorAll('.selection-facts p')].map((line) => line.textContent)).toEqual([
      'The entry is already published and stays as it is.',
      'The entry has a working copy; it does not go live.',
      'A working copy goes live when you open the entry and choose “Publish working copy”.',
    ])
  }, 20_000)

  it.each([
    ['Publish', 'Publish 440 entries?'],
    ['Delete', 'Delete 470 entries?'],
  ])(
    '%s: names the entries whose version the list does not know, and leaves them out',
    async (action, asked) => {
      unknown = (n) => n >= 100 && n < 110
      const { ask, title, warnings } = await chosen()
      await ask(action)
      expect(title()).toBe(asked)
      const said = warnings().find((text) => text?.includes('which versions'))
      expect(said).toContain(
        '10 entries stay as they are, because the list does not know which versions of them it shows.',
      )
      expect(said).toContain(`Fix: Open the entries and choose “${action}” there.`)
      expect(said).toContain('Note 100')
      expect(said).toContain('+ 5 more')
    },
    20_000,
  )

  it('says that the tab has to stay open where no job runs the action', async () => {
    schema.collections = [{ ...notes, bulk: { publish: start('publish') } }]
    const wrapper = await mountSuspended(CollectionList, {
      props: { schema: notes, locale: 'en' },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await wrapper.get('thead input[type="checkbox"]').setValue(true)
    const facts = async (name: string) => {
      await wrapper
        .findAll('[role="toolbar"] button')
        .find((node) => node.text() === name)
        ?.trigger('click')
      await expect
        .poll(() => document.querySelectorAll('.selection-facts p').length, { timeout: 5000 })
        .toBeGreaterThan(0)
      const said = [...document.querySelectorAll('.selection-facts p')].map((line) => line.textContent)
      document.querySelector<HTMLButtonElement>('.ui-dialog__footer button')?.click()
      await expect.poll(() => document.querySelector('[role="dialog"]')).toBeNull()
      return said
    }
    expect(await facts('Delete')).toContain(en['list.runsInTab'])
    expect(await facts('Publish')).not.toContain(en['list.runsInTab'])
  }, 20_000)
})
