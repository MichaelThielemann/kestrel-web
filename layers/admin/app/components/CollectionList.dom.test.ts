import { computed } from 'vue'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError, getQuery, readBody, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi, onTestFinished } from 'vitest'
import type { AdminSchema, ListPage } from '#kestrel-admin/types/api'
import type { SerializedCollection, SerializedField } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { useToast } from '../composables/useToast'
import CollectionList from './CollectionList.vue'
import { spyOnTimer } from '../utils/__fixtures__/timers'

const titleField: SerializedField = { type: 'text', required: true, unique: false, localized: false, label: 'Title' }

const widgetsCollection: SerializedCollection = {
  name: 'widgets',
  mode: 'multi',
  translatable: false,
  routed: false,
  published: false,
  hasSlug: false,
  seo: false,
  status: false,
  layoutField: false,
  blocks: { enabled: false },
  editor: 'fields',
  nav: true,
  placement: 'rail',
  fields: { title: titleField },
  fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
}

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [
    {
      ...widgetsCollection,
      capabilities: {
        listAll: { method: 'GET', path: '/admin/widgets' },
        update: { method: 'PATCH', path: '/widgets/:id' },
      },
    },
  ],
  features: [],
  capabilities: {},
}

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  refresh: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

function stubMatchMedia(matches: boolean) {
  const base: MediaQueryList = {
    matches,
    media: '',
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }
  window.matchMedia = (media: string) => ({ ...base, media })
}

beforeEach(() => stubMatchMedia(false))

const opened: unknown[] = []
mockNuxtImport('navigateTo', () => (to: unknown) => {
  opened.push(to)
  return Promise.resolve()
})

describe('CollectionList of a collection without a title', () => {
  const people: SerializedCollection = {
    ...widgetsCollection,
    translatable: true,
    fields: {
      age: { type: 'number', required: false, unique: false },
      fullName: { ...titleField, label: 'Full name' },
    },
  }

  async function mounted(rows: Record<string, unknown>[]) {
    const queries: Record<string, unknown>[] = []
    schema.locales = { all: ['de', 'en'], primary: 'de', prefixPrimary: false }
    onTestFinished(
      registerEndpoint('/api/admin/widgets', {
        method: 'GET',
        handler: (event): ListPage<unknown> => {
          const query = getQuery(event)
          queries.push(query)
          return {
            items:
              query.locale === 'de' ? rows.map((row) => ({ ...row, fullName: `${String(row.id)} (primary)` })) : rows,
            total: rows.length,
          }
        },
      }),
    )
    const { capabilities } = schema.collections[0]!
    schema.collections[0]!.capabilities = { ...capabilities, readAny: { method: 'GET', path: '/admin/widgets/:id' } }
    onTestFinished(() => {
      schema.locales = { all: ['en'], primary: 'en', prefixPrimary: false }
      schema.collections[0]!.capabilities = capabilities
    })
    const wrapper = await mountSuspended(CollectionList, { props: { schema: people, locale: 'en' } })
    onTestFinished(() => wrapper.unmount())
    return { wrapper, queries, names: () => wrapper.findAll('tbody .record-name').map((name) => name.text()) }
  }

  it('lists the names, finds them and names the row in its actions, with one read where every row has a name', async () => {
    const { wrapper, queries, names } = await mounted([
      { id: 'a', fullName: 'Ada', updatedAt: 0 },
      { id: 'b', fullName: 'Berta', updatedAt: 0 },
    ])
    expect(names()).toEqual(['Ada', 'Berta'])
    expect(queries).toHaveLength(1)
    expect(wrapper.find('[aria-label="Edit Ada"]').exists()).toBe(true)
    await wrapper.get('input[type="search"]').setValue('ber')
    await expect.poll(names).toEqual(['Berta'])
  })

  it('takes the name of the primary language for a row that has none in this one', async () => {
    const { names } = await mounted([
      { id: 'a', fullName: 'Ada', updatedAt: 0 },
      { id: 'b', fullName: null, updatedAt: 0 },
    ])
    await expect.poll(names).toEqual(['Ada', 'b (primary)'])
  })
})

describe('CollectionList bulk bar', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
  })

  it('offers no bulk delete without the delete capability', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/widgets', {
        method: 'GET',
        handler: (): ListPage<unknown> => ({ items: [{ id: 'w1', title: 'One', updatedAt: 0 }], total: 1 }),
      }),
    )

    const wrapper = await mountSuspended(CollectionList, { props: { schema: widgetsCollection } })

    await wrapper.get('thead input[type="checkbox"]').setValue(true)

    const toolbar = wrapper.get('[role="toolbar"]')
    expect(toolbar.text()).not.toContain(en['list.bulkDelete'])

    wrapper.unmount()
  })

  describe('bulk publish gate', () => {
    const workflowCollection: SerializedCollection = {
      ...widgetsCollection,
      workflow: { field: 'status', live: 'published', draft: 'draft' },
    }

    afterEach(() => {
      schema.collections[0]!.capabilities = {
        listAll: { method: 'GET', path: '/admin/widgets' },
        update: { method: 'PATCH', path: '/widgets/:id' },
      }
    })

    it('offers no bulk publish without the update capability', async () => {
      schema.collections[0]!.capabilities = { listAll: { method: 'GET', path: '/admin/widgets' } }
      unregisterAll.push(
        registerEndpoint('/api/admin/widgets', {
          method: 'GET',
          handler: (): ListPage<unknown> => ({ items: [{ id: 'w1', title: 'One', updatedAt: 0 }], total: 1 }),
        }),
      )

      const wrapper = await mountSuspended(CollectionList, { props: { schema: workflowCollection } })

      await wrapper.get('thead input[type="checkbox"]').setValue(true)

      const toolbar = wrapper.get('[role="toolbar"]')
      expect(toolbar.text()).not.toContain(en['list.bulkPublish'])
      expect(toolbar.text()).not.toContain(en['list.bulkUnpublish'])

      wrapper.unmount()
    })

    it('asks before publishing, naming each entry with its last change, and sends nothing until confirmed', async () => {
      const changed = Date.UTC(2026, 10, 3, 14, 30)
      const patched: unknown[] = []
      unregisterAll.push(
        registerEndpoint('/api/admin/widgets', {
          method: 'GET',
          handler: (): ListPage<unknown> => ({
            items: [
              { id: 'w1', title: 'One', updatedAt: changed },
              { id: 'w2', title: 'Two', updatedAt: changed },
            ],
            total: 2,
          }),
        }),
      )
      unregisterAll.push(
        registerEndpoint('/api/widgets/w1', {
          method: 'PATCH',
          handler: async (event) => {
            patched.push(['w1', await readBody(event)])
            return {}
          },
        }),
      )
      unregisterAll.push(
        registerEndpoint('/api/widgets/w2', {
          method: 'PATCH',
          handler: async (event) => {
            patched.push(['w2', await readBody(event)])
            return {}
          },
        }),
      )

      const wrapper = await mountSuspended(CollectionList, {
        props: { schema: workflowCollection },
        attachTo: document.body,
      })
      const dialog = () => document.body.querySelector('.ui-dialog__content')
      const dialogButton = (name: string) =>
        [...(dialog()?.querySelectorAll('button') ?? [])].find((button) => button.textContent?.trim() === name)
      const publish = () =>
        wrapper
          .get('[role="toolbar"]')
          .findAll('button')
          .find((button) => button.text() === en['list.bulkPublish'])

      await wrapper.get('thead input[type="checkbox"]').setValue(true)
      await publish()?.trigger('click')
      await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['list.publishTitlePlural'].replace('{n}', '2')))
      expect(dialog()?.textContent).toContain('One')
      expect(dialog()?.textContent).toContain('Two')
      expect(dialog()?.textContent).toContain(en['list.publishChangedLead'])
      expect(dialog()?.textContent).toContain('2026')
      expect(patched).toEqual([])

      dialogButton(en['common.cancel'])?.click()
      await vi.waitFor(() => expect(dialog()).toBeNull())
      expect(patched).toEqual([])

      await publish()?.trigger('click')
      await vi.waitFor(() => expect(dialogButton(en['list.confirmPublishEntries'].replace('{n}', '2'))).toBeDefined())
      dialogButton(en['list.confirmPublishEntries'].replace('{n}', '2'))?.click()
      await vi.waitFor(() =>
        expect(patched).toEqual([
          ['w1', { status: 'published' }],
          ['w2', { status: 'published' }],
        ]),
      )
      await vi.waitFor(() => expect(dialog()).toBeNull())
      wrapper.unmount()
    })

    it('keeps the publish dialog open when none of the entries went live, with the reason beside each entry and a warning for a refusal', async () => {
      unregisterAll.push(
        registerEndpoint('/api/admin/widgets', {
          method: 'GET',
          handler: (): ListPage<unknown> => ({
            items: [
              { id: 'w1', title: 'One', updatedAt: 0 },
              { id: 'w2', title: 'Two', updatedAt: 0 },
            ],
            total: 2,
          }),
        }),
      )
      unregisterAll.push(
        registerEndpoint('/api/widgets/w1', {
          method: 'PATCH',
          handler: (event) => {
            setResponseStatus(event, 403)
            return { error: 'forbidden', code: 'FORBIDDEN', retryable: false }
          },
        }),
      )

      unregisterAll.push(
        registerEndpoint('/api/widgets/w2', {
          method: 'PATCH',
          handler: (event) => {
            setResponseStatus(event, 403)
            return { error: 'forbidden', code: 'FORBIDDEN', retryable: false }
          },
        }),
      )

      const wrapper = await mountSuspended(CollectionList, {
        props: { schema: workflowCollection },
        attachTo: document.body,
      })
      const dialog = () => document.body.querySelector('.ui-dialog__content')
      await wrapper.get('thead input[type="checkbox"]').setValue(true)
      await wrapper
        .get('[role="toolbar"]')
        .findAll('button')
        .find((button) => button.text() === en['list.bulkPublish'])
        ?.trigger('click')
      await vi.waitFor(() => expect(dialog()).not.toBeNull())
      ;[...(dialog()?.querySelectorAll('button') ?? [])]
        .find((button) => button.textContent?.trim() === en['list.confirmPublishEntries'].replace('{n}', '2'))
        ?.click()

      await vi.waitFor(() => expect(dialog()?.textContent).toContain('Publish: 2 of 2 with errors'))
      const row = dialog()?.querySelector('.bulk-result__row')
      expect(row?.textContent).toContain('One')
      expect(row?.querySelector('.bulk-result__reason')?.textContent).toContain(en['error.status.403'])
      expect(
        [...(dialog()?.querySelectorAll('.bulk-result__reason') ?? [])].map((reason) =>
          reason.getAttribute('data-tone'),
        ),
      ).toEqual(['warning', 'warning'])
      expect(dialog()?.querySelector('.ui-alert')).toBeNull()
      expect(useToast().items.filter((toast) => toast.type === 'warning' || toast.type === 'error')).toEqual([])
      const footer = [...(dialog()?.querySelectorAll('.ui-dialog__footer button') ?? [])].map((button) =>
        button.textContent?.trim(),
      )
      expect(footer).toEqual([en['common.close']])
      dialog()?.querySelector<HTMLButtonElement>('.ui-dialog__footer button')?.click()
      await vi.waitFor(() => expect(dialog()).toBeNull())
      wrapper.unmount()
    })

    it('tones each failed entry by its reason and retries only the entries that may still go through', async () => {
      let attempts = 0
      unregisterAll.push(
        registerEndpoint('/api/admin/widgets', {
          method: 'GET',
          handler: (): ListPage<unknown> => ({
            items: [
              { id: 'w1', title: 'One', updatedAt: 0 },
              { id: 'w2', title: 'Two', updatedAt: 0 },
            ],
            total: 2,
          }),
        }),
      )
      unregisterAll.push(
        registerEndpoint('/api/widgets/w1', {
          method: 'PATCH',
          handler: (event) => {
            attempts += 1
            if (attempts > 1) return {}
            setResponseStatus(event, 503)
            return { error: 'busy', code: 'TRANSIENT', retryable: true }
          },
        }),
      )
      let refusals = 0
      unregisterAll.push(
        registerEndpoint('/api/widgets/w2', {
          method: 'PATCH',
          handler: (event) => {
            refusals += 1
            setResponseStatus(event, 403)
            return { error: 'forbidden', code: 'FORBIDDEN', retryable: false }
          },
        }),
      )

      const wrapper = await mountSuspended(CollectionList, {
        props: { schema: workflowCollection },
        attachTo: document.body,
      })
      const dialog = () => document.body.querySelector('.ui-dialog__content')
      const dialogButton = (name: string) =>
        [...(dialog()?.querySelectorAll('button') ?? [])].find((button) => button.textContent?.trim() === name)
      await wrapper.get('thead input[type="checkbox"]').setValue(true)
      await wrapper
        .get('[role="toolbar"]')
        .findAll('button')
        .find((button) => button.text() === en['list.bulkPublish'])
        ?.trigger('click')
      await vi.waitFor(() => expect(dialogButton(en['list.confirmPublishEntries'].replace('{n}', '2'))).toBeDefined())
      dialogButton(en['list.confirmPublishEntries'].replace('{n}', '2'))?.click()

      await vi.waitFor(() => expect(dialog()?.querySelectorAll('.bulk-result__reason')).toHaveLength(2))
      const tones = [...(dialog()?.querySelectorAll('.bulk-result__reason') ?? [])].map((reason) =>
        reason.getAttribute('data-tone'),
      )
      expect(tones).toEqual(['error', 'warning'])
      expect(dialog()?.querySelector('.bulk-result__reason .ui-message-lines__part--id')).toBeNull()
      expect(dialog()?.querySelector('.ui-alert')).toBeNull()
      expect(dialogButton(en['list.confirmPublishEntries'].replace('{n}', '2'))).toBeUndefined()
      expect(useToast().items.filter((toast) => toast.type === 'warning' || toast.type === 'error')).toEqual([])

      dialogButton(en['common.retry'])?.click()
      await vi.waitFor(() => expect(dialog()?.querySelectorAll('.bulk-result__reason')).toHaveLength(1))
      expect(attempts).toBe(2)
      expect(refusals).toBe(1)
      expect(dialog()?.querySelector('.bulk-result__reason')?.getAttribute('data-tone')).toBe('warning')
      expect(useToast().items.map((toast) => toast.message)).not.toContain(en['list.publishDone'].replace('{n}', '1'))
      dialogButton(en['common.close'])?.click()
      await vi.waitFor(() => expect(dialog()).toBeNull())
      expect(useToast().items.map((toast) => toast.message)).toContain(en['list.publishDone'].replace('{n}', '1'))
      wrapper.unmount()
    })

    it('keeps the dialog open after a partial publish with only the failed entries, and toasts the total once the dialog closes', async () => {
      useToast().clear()
      let attempts = 0
      unregisterAll.push(
        registerEndpoint('/api/admin/widgets', {
          method: 'GET',
          handler: (): ListPage<unknown> => ({
            items: [
              { id: 'w1', title: 'One', updatedAt: 1 },
              { id: 'w2', title: 'Two', updatedAt: 1 },
              { id: 'w3', title: 'Three', updatedAt: 1 },
            ],
            total: 3,
          }),
        }),
      )
      unregisterAll.push(registerEndpoint('/api/widgets/w1', { method: 'PATCH', handler: () => ({}) }))
      unregisterAll.push(
        registerEndpoint('/api/widgets/w2', {
          method: 'PATCH',
          handler: (event) => {
            attempts += 1
            if (attempts > 1) return {}
            setResponseStatus(event, 503)
            return { error: 'busy', code: 'TRANSIENT', retryable: true }
          },
        }),
      )
      unregisterAll.push(
        registerEndpoint('/api/widgets/w3', {
          method: 'PATCH',
          handler: (event) => {
            setResponseStatus(event, 403)
            return { error: 'forbidden', code: 'FORBIDDEN', retryable: false }
          },
        }),
      )

      const wrapper = await mountSuspended(CollectionList, {
        props: { schema: workflowCollection },
        attachTo: document.body,
      })
      const dialog = () => document.body.querySelector('.ui-dialog__content')
      const dialogButton = (name: string) =>
        [...(dialog()?.querySelectorAll('button') ?? [])].find((button) => button.textContent?.trim() === name)
      const rowNames = () =>
        [...(dialog()?.querySelectorAll('.bulk-result__row .ui-reference-list__label') ?? [])].map((label) =>
          label.textContent?.trim(),
        )
      await wrapper.get('thead input[type="checkbox"]').setValue(true)
      await wrapper
        .get('[role="toolbar"]')
        .findAll('button')
        .find((button) => button.text() === en['list.bulkPublish'])
        ?.trigger('click')
      await vi.waitFor(() => expect(dialogButton(en['list.confirmPublishEntries'].replace('{n}', '3'))).toBeDefined())
      dialogButton(en['list.confirmPublishEntries'].replace('{n}', '3'))?.click()

      await vi.waitFor(() =>
        expect(dialog()?.textContent).toContain(
          en['list.publishOutcome'].replace('{done}', '1').replace('{failed}', '2'),
        ),
      )
      expect(rowNames()).toEqual(['Two', 'Three'])
      expect(dialog()?.textContent).not.toContain(en['list.publishIntro'])
      expect(dialog()?.textContent).not.toContain(en['list.publishChangedLead'])
      expect(document.body.querySelector('.ui-dialog__title')?.textContent?.trim()).toBe('Publish: 2 of 3 with errors')
      expect(
        [...(dialog()?.querySelectorAll('.bulk-result__heading') ?? [])].map((heading) => heading.textContent),
      ).toEqual([en['bulkJob.heading.retry'], en['list.publishRefusedHeading']])
      expect(
        [...(dialog()?.querySelectorAll('.bulk-result__reason') ?? [])].map((reason) =>
          reason.getAttribute('data-tone'),
        ),
      ).toEqual(['error', 'warning'])
      expect(useToast().items).toEqual([])

      dialogButton(en['common.retry'])?.click()
      await vi.waitFor(() => expect(rowNames()).toEqual(['Three']))
      expect(attempts).toBe(2)
      expect(dialog()?.textContent).toContain(en['list.publishOutcome'].replace('{done}', '2').replace('{failed}', '1'))
      expect(
        [...(dialog()?.querySelectorAll('.ui-dialog__footer button') ?? [])].map((button) =>
          button.textContent?.trim(),
        ),
      ).toEqual([en['common.close']])
      expect(dialog()?.querySelector('.bulk-result__heading')?.textContent).toBe(en['list.publishRefusedHeading'])
      dialogButton(en['common.close'])?.click()
      await vi.waitFor(() => expect(dialog()).toBeNull())
      expect(useToast().items.map((toast) => [toast.type, toast.message])).toEqual([
        ['success', en['list.publishDone'].replace('{n}', '2')],
      ])
      wrapper.unmount()
    })

    it('retries with the updatedAt the entry had when the dialog opened, so a save elsewhere since reads as a refusal', async () => {
      let stored = 1
      const sent: unknown[] = []
      unregisterAll.push(
        registerEndpoint('/api/admin/widgets', {
          method: 'GET',
          handler: (): ListPage<unknown> => ({
            items: [
              { id: 'w1', title: 'One', updatedAt: stored },
              { id: 'w2', title: 'Two', updatedAt: 1 },
            ],
            total: 2,
          }),
        }),
      )
      unregisterAll.push(
        registerEndpoint('/api/widgets/w1', {
          method: 'PATCH',
          handler: (event) => {
            sent.push(getQuery(event).expectedUpdatedAt)
            if (sent.length === 1) {
              stored = 2
              setResponseStatus(event, 503)
              return { error: 'busy', code: 'TRANSIENT', retryable: true }
            }
            setResponseStatus(event, 409)
            return {
              error: 'document was updated since it was read',
              code: 'CONFLICT',
              retryable: false,
              details: { reason: 'stale', updatedAt: stored },
            }
          },
        }),
      )

      unregisterAll.push(registerEndpoint('/api/widgets/w2', { method: 'PATCH', handler: () => ({}) }))

      const wrapper = await mountSuspended(CollectionList, {
        props: { schema: workflowCollection },
        attachTo: document.body,
      })
      const dialog = () => document.body.querySelector('.ui-dialog__content')
      const dialogButton = (name: string) =>
        [...(dialog()?.querySelectorAll('button') ?? [])].find((button) => button.textContent?.trim() === name)
      await wrapper.get('thead input[type="checkbox"]').setValue(true)
      await wrapper
        .get('[role="toolbar"]')
        .findAll('button')
        .find((button) => button.text() === en['list.bulkPublish'])
        ?.trigger('click')
      await vi.waitFor(() => expect(dialogButton(en['list.confirmPublishEntries'].replace('{n}', '2'))).toBeDefined())
      dialogButton(en['list.confirmPublishEntries'].replace('{n}', '2'))?.click()
      await vi.waitFor(() => expect(dialogButton(en['common.retry'])).toBeDefined())

      dialogButton(en['common.retry'])?.click()
      await vi.waitFor(() =>
        expect(dialog()?.querySelector('.bulk-result__reason')?.textContent).toContain(en['list.statusStale']),
      )
      expect(sent).toEqual(['1', '1'])
      expect(dialog()?.querySelector('.bulk-result__reason')?.getAttribute('data-tone')).toBe('warning')
      dialogButton(en['common.close'])?.click()
      await vi.waitFor(() => expect(dialog()).toBeNull())
      wrapper.unmount()
    })

    it('asks before taking several entries back and says what stops being public', async () => {
      const patched: string[] = []
      unregisterAll.push(
        registerEndpoint('/api/admin/widgets', {
          method: 'GET',
          handler: (): ListPage<unknown> => ({
            items: [
              { id: 'w1', title: 'One', updatedAt: 0, status: 'published' },
              { id: 'w2', title: 'Two', updatedAt: 0, status: 'published' },
              { id: 'w3', title: 'Three', updatedAt: 0, status: 'draft' },
            ],
            total: 3,
          }),
        }),
      )
      for (const id of ['w1', 'w2', 'w3'])
        unregisterAll.push(
          registerEndpoint(`/api/widgets/${id}`, {
            method: 'PATCH',
            handler: () => {
              patched.push(id)
              return {}
            },
          }),
        )

      const wrapper = await mountSuspended(CollectionList, {
        props: { schema: workflowCollection },
        attachTo: document.body,
      })
      const dialog = () => document.body.querySelector('.ui-dialog__content')
      await wrapper.get('thead input[type="checkbox"]').setValue(true)
      await wrapper
        .get('[role="toolbar"]')
        .findAll('button')
        .find((button) => button.text() === en['list.bulkUnpublish'])
        ?.trigger('click')

      await vi.waitFor(() =>
        expect(dialog()?.textContent).toContain(en['list.unpublishTitlePlural'].replace('{n}', '2')),
      )
      expect(dialog()?.textContent).toContain(en['list.offline_other'].replace('{n}', '2'))
      expect(dialog()?.textContent).not.toContain(en['list.publishIntro'])
      expect(patched).toEqual([])
      ;[...(dialog()?.querySelectorAll('button') ?? [])]
        .find((button) => button.textContent?.trim() === en['list.confirmUnpublishEntries'].replace('{n}', '2'))
        ?.click()

      await vi.waitFor(() => expect(patched.sort()).toEqual(['w1', 'w2']))
      await vi.waitFor(() => expect(dialog()).toBeNull())
      wrapper.unmount()
    })

    it('takes a single entry back without asking', async () => {
      const patched: unknown[] = []
      unregisterAll.push(
        registerEndpoint('/api/admin/widgets', {
          method: 'GET',
          handler: (): ListPage<unknown> => ({ items: [{ id: 'w1', title: 'One', updatedAt: 0 }], total: 1 }),
        }),
      )
      unregisterAll.push(
        registerEndpoint('/api/widgets/w1', {
          method: 'PATCH',
          handler: async (event) => {
            patched.push(await readBody(event))
            return {}
          },
        }),
      )

      const wrapper = await mountSuspended(CollectionList, {
        props: { schema: workflowCollection },
        attachTo: document.body,
      })
      await wrapper.get('thead input[type="checkbox"]').setValue(true)
      await wrapper
        .get('[role="toolbar"]')
        .findAll('button')
        .find((button) => button.text() === en['list.bulkUnpublish'])
        ?.trigger('click')

      await vi.waitFor(() => expect(patched).toEqual([{ status: 'draft' }]))
      expect(document.body.querySelector('.ui-dialog__content')).toBeNull()
      wrapper.unmount()
    })

    it('offers bulk publish with the update capability', async () => {
      unregisterAll.push(
        registerEndpoint('/api/admin/widgets', {
          method: 'GET',
          handler: (): ListPage<unknown> => ({ items: [{ id: 'w1', title: 'One', updatedAt: 0 }], total: 1 }),
        }),
      )

      const wrapper = await mountSuspended(CollectionList, { props: { schema: workflowCollection } })

      await wrapper.get('thead input[type="checkbox"]').setValue(true)

      const toolbar = wrapper.get('[role="toolbar"]')
      expect(toolbar.text()).toContain(en['list.bulkPublish'])
      expect(toolbar.text()).toContain(en['list.bulkUnpublish'])

      wrapper.unmount()
    })
  })

  describe('search', () => {
    const news = Array.from({ length: 80 }, (_, index) => ({
      id: `n${index + 1}`,
      title: index === 60 ? 'Sommerfest' : `News ${index + 1}`,
      updatedAt: 0,
    }))
    const asked: Record<string, unknown>[] = []

    afterEach(() => {
      asked.splice(0)
      schema.locales = { all: ['en'], primary: 'en', prefixPrimary: false }
      schema.collections[0]!.capabilities = {
        listAll: { method: 'GET', path: '/admin/widgets' },
        update: { method: 'PATCH', path: '/widgets/:id' },
      }
    })

    function serve(
      items: (locale: unknown) => Record<string, unknown>[],
      fail?: (query: Record<string, unknown>) => boolean,
    ) {
      unregisterAll.push(
        registerEndpoint('/api/admin/widgets', {
          method: 'GET',
          handler: (event): ListPage<unknown> => {
            const query = getQuery(event)
            asked.push(query)
            if (fail?.(query)) throw createError({ statusCode: 500 })
            const all = items(query.locale)
            const offset = Number(query.offset ?? 0)
            return { items: all.slice(offset, offset + Number(query.limit ?? 25)), total: all.length }
          },
        }),
      )
    }

    const titles = (wrapper: { findAll: (selector: string) => { text: () => string }[] }): string[] =>
      wrapper.findAll('tbody tr').map((row) => row.text())

    it('names the search field by itself, so that its own clear button stays out of the name', async () => {
      serve(() => news)
      const wrapper = await mountSuspended(CollectionList, { props: { schema: widgetsCollection } })
      const search = wrapper.get('input[type="search"]')
      await search.setValue('sommerfest')

      expect(search.attributes('aria-label')).toBe(en['list.search'])
      expect(search.element.closest('label')).toBeNull()
      expect(wrapper.find(`button[aria-label="${en['input.clearSearch']}"]`).exists()).toBe(true)
      wrapper.unmount()
    })

    it("finds an entry on another page, hides the pager while searching and reads the pages with the list's sort", async () => {
      serve(() => news)
      const wrapper = await mountSuspended(CollectionList, { props: { schema: widgetsCollection } })
      expect(wrapper.find('.list__pager').exists()).toBe(true)

      const delays = spyOnTimer('setTimeout')
      await wrapper.get('input[type="search"]').setValue('sommerfest')
      await vi.waitFor(() => expect(titles(wrapper).some((text) => text.includes('Sommerfest'))).toBe(true))
      expect(delays()).toContain(250)
      await vi.waitFor(() => expect(wrapper.text()).toContain(en['list.searchResult_one'].replace('{total}', '1')))
      expect(titles(wrapper)).toHaveLength(1)
      expect(wrapper.find('.list__pager').exists()).toBe(false)
      expect(asked.filter((query) => query.limit === '100').map((query) => [query.offset, query.sort])).toEqual([
        ['0', '-updatedAt'],
      ])

      await wrapper.get('input[type="search"]').setValue('news 7')
      expect(titles(wrapper)).toHaveLength(11)
      expect(asked.filter((query) => query.limit === '100')).toHaveLength(1)

      await wrapper.get('input[type="search"]').setValue('')
      expect(titles(wrapper)).toHaveLength(25)
      expect(wrapper.find('.list__pager').exists()).toBe(true)

      await wrapper.get('input[type="search"]').setValue('sommerfest')
      await vi.waitFor(() => expect(asked.filter((query) => query.limit === '100')).toHaveLength(2))
      wrapper.unmount()
    })

    it('publishes an entry found on another page with the updatedAt it was listed with', async () => {
      const stamped = news.map((item, index) => ({ ...item, status: 'draft', updatedAt: 1000 + index }))
      serve(() => stamped)
      const sent: unknown[] = []
      unregisterAll.push(
        registerEndpoint('/api/widgets/n61', {
          method: 'PATCH',
          handler: (event) => {
            sent.push(getQuery(event))
            return {}
          },
        }),
      )
      const wrapper = await mountSuspended(CollectionList, {
        props: { schema: { ...widgetsCollection, workflow: { field: 'status', live: 'published', draft: 'draft' } } },
        attachTo: document.body,
      })

      await wrapper.get('input[type="search"]').setValue('sommerfest')
      await vi.waitFor(() => expect(titles(wrapper)).toHaveLength(1))
      await wrapper.get('thead input[type="checkbox"]').setValue(true)
      await wrapper
        .get('[role="toolbar"]')
        .findAll('button')
        .find((button) => button.text() === en['list.bulkPublish'])
        ?.trigger('click')

      await vi.waitFor(() => expect(sent).toEqual([{ expectedUpdatedAt: '1060' }]))
      wrapper.unmount()
    })

    it('counts the hits in the footer while a search is active and the whole collection otherwise', async () => {
      const few = [
        { id: 'a', title: 'Apple', updatedAt: 0 },
        { id: 'b', title: 'Apricot', updatedAt: 0 },
        { id: 'c', title: 'Banana', updatedAt: 0 },
      ]
      serve(() => few)
      const wrapper = await mountSuspended(CollectionList, { props: { schema: widgetsCollection } })
      await vi.waitFor(() =>
        expect(wrapper.get('.list__page').text()).toBe(
          en['list.page'].replace('{page}', '1').replace('{totalPages}', '1').replace('{total}', '3'),
        ),
      )

      await wrapper.get('input[type="search"]').setValue('ap')
      await vi.waitFor(() =>
        expect(wrapper.get('.list__page').text()).toBe(
          en['list.pageHits_other'].replace('{page}', '1').replace('{totalPages}', '1').replace('{hits}', '2'),
        ),
      )

      await wrapper.get('input[type="search"]').setValue('ban')
      await vi.waitFor(() =>
        expect(wrapper.get('.list__page').text()).toBe(
          en['list.pageHits_one'].replace('{page}', '1').replace('{totalPages}', '1'),
        ),
      )

      await wrapper.get('input[type="search"]').setValue('')
      await vi.waitFor(() => expect(wrapper.get('.list__page').text()).toContain('3'))
      expect(wrapper.get('.list__page').text()).toBe(
        en['list.page'].replace('{page}', '1').replace('{totalPages}', '1').replace('{total}', '3'),
      )
      wrapper.unmount()
    })

    it('searches the first text field of a collection that has no title field', async () => {
      const named = Array.from({ length: 40 }, (_, index) => ({
        id: `r${index + 1}`,
        name: index === 30 ? 'Zeppelin' : `Room ${index + 1}`,
        updatedAt: 0,
      }))
      serve(() => named)
      const byName: SerializedCollection = { ...widgetsCollection, fields: { name: titleField } }
      const wrapper = await mountSuspended(CollectionList, { props: { schema: byName } })
      await wrapper.get('input[type="search"]').setValue('zeppelin')
      await vi.waitFor(() => expect(titles(wrapper)).toHaveLength(1))
      wrapper.unmount()
    })

    it('stops reading further pages when the search is cleared', async () => {
      const many = Array.from({ length: 250 }, (_, index) => ({
        id: `m${index + 1}`,
        title: `Entry ${index + 1}`,
        updatedAt: 0,
      }))
      let release = (): void => {}
      const held = new Promise<void>((resolve) => {
        release = resolve
      })
      unregisterAll.push(
        registerEndpoint('/api/admin/widgets', {
          method: 'GET',
          handler: async (event): Promise<ListPage<unknown>> => {
            const query = getQuery(event)
            asked.push(query)
            if (query.offset === '100') await held
            const offset = Number(query.offset ?? 0)
            return { items: many.slice(offset, offset + Number(query.limit ?? 25)), total: many.length }
          },
        }),
      )
      const wrapper = await mountSuspended(CollectionList, { props: { schema: widgetsCollection } })

      await wrapper.get('input[type="search"]').setValue('entry')
      await vi.waitFor(() => expect(asked.filter((query) => query.limit === '100')).toHaveLength(2))
      await wrapper.get('input[type="search"]').setValue('')
      release()
      await new Promise((resolve) => setTimeout(resolve, 300))
      expect(asked.filter((query) => query.limit === '100').map((query) => query.offset)).toEqual(['0', '99'])
      expect(titles(wrapper)).toHaveLength(25)
      wrapper.unmount()
    })

    it('finds an entry without a title in the list locale through its primary-locale title', async () => {
      schema.locales = { all: ['de', 'en'], primary: 'de', prefixPrimary: false }
      serve((locale) =>
        news.map((entry) =>
          locale === 'en' ? { ...entry, title: entry.title === 'Sommerfest' ? null : entry.title } : entry,
        ),
      )
      const wrapper = await mountSuspended(CollectionList, {
        props: { schema: { ...widgetsCollection, translatable: true }, locale: 'en' },
      })

      await wrapper.get('input[type="search"]').setValue('Sommer')
      await vi.waitFor(() => expect(titles(wrapper).some((text) => text.includes('Sommerfest'))).toBe(true))
      expect(asked.filter((query) => query.limit === '100').map((query) => query.locale)).toEqual(['en', 'de'])
      wrapper.unmount()
    })

    it('stays on the loaded page and says so when the other pages cannot be read', async () => {
      serve(
        () => news,
        (query) => query.limit === '100',
      )
      const wrapper = await mountSuspended(CollectionList, { props: { schema: widgetsCollection } })

      await wrapper.get('input[type="search"]').setValue('Sommerfest')
      await vi.waitFor(() => expect(wrapper.text()).toContain(en['list.searchPageOnly'].replace(/\.$/, '')))
      expect(wrapper.get('.ui-alert--warning .ui-message-lines__technical').text()).toContain(
        en['error.idSegment'].split('{')[0]?.trim(),
      )
      expect(wrapper.get('.ui-alert--warning .ui-alert__actions').text()).toBe(en['common.retry'])
      expect(wrapper.get('.list__page').text()).toBe(
        en['list.pageHitsOnPage_other'].replace('{page}', '1').replace('{totalPages}', '4').replace('{hits}', '0'),
      )
      expect(wrapper.text()).toContain(en['list.noSearchMatch.desc'].replace('{query}', 'Sommerfest'))
      expect(wrapper.find('.list__pager').exists()).toBe(true)
      wrapper.unmount()
    })

    it('says that no entry matches when the whole collection fits on one page', async () => {
      serve(() => news.slice(0, 3))
      const wrapper = await mountSuspended(CollectionList, { props: { schema: widgetsCollection } })

      await wrapper.get('input[type="search"]').setValue('Sommerfest')
      expect(wrapper.text()).toContain(en['list.noSearchMatch.anyPage'].replace('{query}', 'Sommerfest'))
      await new Promise((resolve) => setTimeout(resolve, 300))
      expect(asked.filter((query) => query.limit === '100')).toHaveLength(0)
      wrapper.unmount()
    })

    it('keeps the tree when a search is typed in the tree view and reads no further pages', async () => {
      schema.collections[0]!.capabilities = {
        listAll: { method: 'GET', path: '/admin/widgets' },
        tree: { method: 'GET', path: '/admin/widgets/tree' },
      }
      unregisterAll.push(
        registerEndpoint('/api/admin/widgets/tree', {
          method: 'GET',
          handler: () => news.map((entry) => ({ id: entry.id, parent: null, label: entry.title, paths: {}, live: {} })),
        }),
      )
      serve(() => news)
      const wrapper = await mountSuspended(CollectionList, { props: { schema: widgetsCollection } })
      await vi.waitFor(() => expect(wrapper.findAll('[aria-level]').length).toBe(80))

      await wrapper.get('input[type="search"]').setValue('Sommerfest')
      await vi.waitFor(() => expect(wrapper.findAll('[aria-level]').length).toBe(1))
      expect(wrapper.find('[role="treegrid"]').exists()).toBe(true)
      await new Promise((resolve) => setTimeout(resolve, 300))
      expect(asked.filter((query) => query.limit === '100')).toHaveLength(0)
      wrapper.unmount()
    })
  })
})

describe('CollectionList load failure', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
  })

  it('sets the cause, what to do and the error id apart in its box', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/widgets', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 503)
          return {
            error: 'the disk is full',
            code: 'TRANSIENT',
            step: 'content.list',
            details: { reason: 'storage-full' },
          }
        },
      }),
    )
    const wrapper = await mountSuspended(CollectionList, {
      props: { schema: widgetsCollection },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.find('.list__error').exists()).toBe(true), { timeout: 8000, interval: 100 })
    const box = wrapper.get('.list__error')
    expect(box.find('.ui-message-lines__message').text()).not.toContain('(')
    expect(box.find('.fix-line').exists()).toBe(true)
    expect(box.find('.ui-message-lines__technical .ui-message-lines__part--id').exists()).toBe(true)
    wrapper.unmount()
  }, 15_000)
})

describe('CollectionList delete from a row', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    schema.collections[0]!.capabilities = {
      listAll: { method: 'GET', path: '/admin/widgets' },
      update: { method: 'PATCH', path: '/widgets/:id' },
    }
  })

  it('keeps focus on the pressed button, shown as busy, while the entry is read', async () => {
    let answer = () => {}
    const held = new Promise<void>((resolve) => {
      answer = resolve
    })
    unregisterAll.push(
      registerEndpoint('/api/admin/widgets', {
        method: 'GET',
        handler: (): ListPage<unknown> => ({
          items: [{ id: 'w1', title: 'One', status: 'draft', updatedAt: 1 }],
          total: 1,
        }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/widgets/w1', {
        method: 'GET',
        handler: async () => {
          await held
          return { id: 'w1', status: 'draft' }
        },
      }),
    )
    schema.collections[0]!.capabilities = {
      listAll: { method: 'GET', path: '/admin/widgets' },
      readAny: { method: 'GET', path: '/admin/widgets/:id' },
      delete: { method: 'DELETE', path: '/widgets/:id' },
    }
    schema.collections[0]!.workflow = { field: 'status', live: 'published', draft: 'draft' }
    onTestFinished(() => {
      delete schema.collections[0]!.workflow
    })
    const wrapper = await mountSuspended(CollectionList, {
      props: { schema: { ...widgetsCollection, workflow: { field: 'status', live: 'published', draft: 'draft' } } },
      attachTo: document.body,
    })
    const name = `[aria-label="${en['list.rowDelete'].replace('{name}', 'One')}"]`
    await vi.waitFor(() => expect(wrapper.find(name).exists()).toBe(true))
    const button = wrapper.get<HTMLButtonElement>(name)

    button.element.focus()
    await button.trigger('click')

    expect(button.attributes('aria-busy')).toBe('true')
    expect(button.attributes('disabled')).toBeUndefined()
    expect(document.activeElement).toBe(button.element)
    answer()
    await vi.waitFor(() => expect(document.body.querySelector('.ui-dialog__content')).not.toBeNull())
    wrapper.unmount()
  })
})

describe('CollectionList duplicate', () => {
  const unregisterAll: (() => void)[] = []
  const readable = {
    listAll: { method: 'GET', path: '/admin/widgets' },
    readAny: { method: 'GET', path: '/admin/widgets/:id' },
  } as const
  const created: Record<string, unknown>[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    schema.collections[0]!.capabilities = {
      listAll: { method: 'GET', path: '/admin/widgets' },
      update: { method: 'PATCH', path: '/widgets/:id' },
    }
    created.splice(0)
    opened.splice(0)
  })

  function serve() {
    unregisterAll.push(
      registerEndpoint('/api/admin/widgets', {
        method: 'GET',
        handler: (): ListPage<unknown> => ({ items: [{ id: 'w1', title: 'One', updatedAt: 0 }], total: 1 }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/widgets/w1', {
        method: 'GET',
        handler: () => ({ id: 'w1', title: 'One', createdAt: 0, updatedAt: 0 }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/widgets', {
        method: 'POST',
        handler: async (event) => {
          created.push(await readBody(event))
          return { id: 'w2', title: 'One (copy)', createdAt: 0, updatedAt: 0 }
        },
      }),
    )
  }

  it('offers a duplicate button on every row only with the create and read verbs', async () => {
    serve()
    schema.collections[0]!.capabilities = { ...readable }
    const without = await mountSuspended(CollectionList, { props: { schema: widgetsCollection } })
    expect(without.find(`[aria-label="${en['list.rowDuplicate'].replace('{name}', 'One')}"]`).exists()).toBe(false)
    without.unmount()

    schema.collections[0]!.capabilities = { ...readable, create: { method: 'POST', path: '/widgets' } }
    const withCreate = await mountSuspended(CollectionList, { props: { schema: widgetsCollection } })
    expect(withCreate.find(`[aria-label="${en['list.rowDuplicate'].replace('{name}', 'One')}"]`).exists()).toBe(true)
    withCreate.unmount()

    schema.collections[0]!.capabilities = { listAll: readable.listAll, create: { method: 'POST', path: '/widgets' } }
    const withoutRead = await mountSuspended(CollectionList, { props: { schema: widgetsCollection } })
    expect(withoutRead.find(`[aria-label="${en['list.rowDuplicate'].replace('{name}', 'One')}"]`).exists()).toBe(false)
    withoutRead.unmount()
  })

  it('repeats the secondary columns as a second line under the title for narrow screens', async () => {
    serve()
    schema.collections[0]!.capabilities = { ...readable }
    const wrapper = await mountSuspended(CollectionList, { props: { schema: widgetsCollection } })
    const table = wrapper.find('table.list-table')
    expect(table.find('th.list-table__col--updatedAt').exists()).toBe(true)
    const sub = table.find('td.list-table__col--title .list-table__sub')
    expect(sub.exists()).toBe(true)
    expect(sub.find('.list-table__sub-updatedAt').text()).not.toBe('')
    expect(sub.attributes('aria-hidden')).toBeUndefined()
    wrapper.unmount()
  })

  it('creates the copy of a row with the suffix on its title and opens it', async () => {
    serve()
    schema.collections[0]!.capabilities = { ...readable, create: { method: 'POST', path: '/widgets' } }
    const wrapper = await mountSuspended(CollectionList, { props: { schema: widgetsCollection } })

    await wrapper.get(`[aria-label="${en['list.rowDuplicate'].replace('{name}', 'One')}"]`).trigger('click')

    await vi.waitFor(() => expect(opened).toEqual(['/admin/widgets/w2']))
    expect(created).toEqual([{ title: `One ${en['duplicate.suffix']}` }])
    wrapper.unmount()
  })

  it('offers no duplicate button on a row that has no version in the shown language', async () => {
    unregisterAll.push(
      registerEndpoint('/api/admin/widgets', {
        method: 'GET',
        handler: (): ListPage<unknown> => ({
          items: [
            { id: 'w1', title: 'One', updatedAt: 0, _translations: { en: true } },
            { id: 'w2', title: null, updatedAt: 0, _translations: { en: false } },
          ],
          total: 2,
        }),
      }),
    )
    schema.collections[0]!.capabilities = { ...readable, create: { method: 'POST', path: '/widgets' } }
    const wrapper = await mountSuspended(CollectionList, { props: { schema: widgetsCollection, locale: 'en' } })

    expect(wrapper.find(`[aria-label="${en['list.rowDuplicate'].replace('{name}', 'One')}"]`).exists()).toBe(true)
    expect(wrapper.findAll(`button[aria-label^="${en['list.rowDuplicate'].split('{name}')[0]}"]`)).toHaveLength(1)
    wrapper.unmount()
  })

  it('reloads the list when the record to copy is gone and tells the editor without status code or error id', async () => {
    let lists = 0
    unregisterAll.push(
      registerEndpoint('/api/admin/widgets', {
        method: 'GET',
        handler: (): ListPage<unknown> => {
          lists++
          return { items: [{ id: 'w1', title: 'One', updatedAt: 0 }], total: 1 }
        },
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/widgets/w1', {
        method: 'GET',
        handler: (event) => {
          setResponseStatus(event, 404)
          return { error: 'widgets/w1 not found', code: 'NOT_FOUND' }
        },
      }),
    )
    schema.collections[0]!.capabilities = { ...readable, create: { method: 'POST', path: '/widgets' } }
    const wrapper = await mountSuspended(CollectionList, { props: { schema: widgetsCollection } })
    const before = lists

    await wrapper.get(`[aria-label="${en['list.rowDuplicate'].replace('{name}', 'One')}"]`).trigger('click')

    await vi.waitFor(() => expect(lists).toBeGreaterThan(before))
    expect(opened).toEqual([])
    wrapper.unmount()
  })

  it('folds duplicate and delete into one menu per row on a phone, so the row keeps two controls', async () => {
    stubMatchMedia(true)
    serve()
    schema.collections[0]!.capabilities = {
      ...readable,
      create: { method: 'POST', path: '/widgets' },
      delete: { method: 'DELETE', path: '/widgets/:id' },
    }
    const wrapper = await mountSuspended(CollectionList, { props: { schema: widgetsCollection } })
    await vi.waitFor(() =>
      expect(wrapper.find(`[aria-label="${en['list.rowMore'].replace('{name}', 'One')}"]`).exists()).toBe(true),
    )

    expect(wrapper.find(`[aria-label="${en['list.rowDuplicate'].replace('{name}', 'One')}"]`).exists()).toBe(false)
    expect(wrapper.find(`[aria-label="${en['list.rowDelete'].replace('{name}', 'One')}"]`).exists()).toBe(false)
    expect(wrapper.find(`[aria-label="${en['list.rowEdit'].replace('{name}', 'One')}"]`).exists()).toBe(true)
    wrapper.unmount()
  })
})

describe('CollectionList working copy filter in the tree view', () => {
  const entries = [
    { id: 'w1', title: 'Untouched', updatedAt: 0 },
    { id: 'w2', title: 'Changed', updatedAt: 0, _workingCopy: true },
  ]
  const published: SerializedCollection = {
    ...widgetsCollection,
    status: true,
    workflow: { field: 'status', draft: 'draft', live: 'published' },
  }

  async function mounted(copies: typeof entries) {
    const { capabilities } = schema.collections[0]!
    schema.collections[0]!.capabilities = {
      listAll: { method: 'GET', path: '/admin/widgets' },
      tree: { method: 'GET', path: '/admin/widgets/tree' },
      listWorkingCopies: { method: 'GET', path: '/admin/widgets/working-copies' },
    }
    onTestFinished(() => {
      schema.collections[0]!.capabilities = capabilities
    })
    onTestFinished(
      registerEndpoint('/api/admin/widgets', {
        method: 'GET',
        handler: (): ListPage<unknown> => ({ items: entries, total: entries.length }),
      }),
    )
    onTestFinished(
      registerEndpoint('/api/admin/widgets/tree', {
        method: 'GET',
        handler: () =>
          entries.map((entry) => ({ id: entry.id, parent: null, label: entry.title, paths: {}, live: {} })),
      }),
    )
    onTestFinished(
      registerEndpoint('/api/admin/widgets/working-copies', {
        method: 'GET',
        handler: (): ListPage<unknown> => ({ items: copies, total: copies.length }),
      }),
    )
    const wrapper = await mountSuspended(CollectionList, { props: { schema: published }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('[role="treegrid"]').exists()).toBe(true))
    const filter = () => wrapper.get('[data-test="working-copy-filter"]').trigger('click')
    const view = (name: string) => wrapper.findAll('[aria-pressed]').find((button) => button.text() === name)!
    const names = () => wrapper.findAll('tbody .record-name').map((name) => name.text())
    return { wrapper, filter, view, names }
  }

  it('lists the working copies flat with the list shown as chosen, and brings the tree back when released', async () => {
    const { wrapper, filter, view, names } = await mounted([entries[1]!])
    await filter()
    await vi.waitFor(() => expect(names()).toEqual(['Changed']))
    expect(wrapper.find('[role="treegrid"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="working-copy-badge"]').exists()).toBe(true)
    expect(view(en['tree.viewList']).attributes('aria-pressed')).toBe('true')
    expect(view(en['tree.viewTree']).attributes('aria-pressed')).toBe('false')

    await filter()
    await vi.waitFor(() => expect(wrapper.find('[role="treegrid"]').exists()).toBe(true))
    expect(view(en['tree.viewTree']).attributes('aria-pressed')).toBe('true')
  })

  it('releases the filter when the tree is chosen', async () => {
    const { wrapper, filter, view } = await mounted([entries[1]!])
    await filter()
    await vi.waitFor(() => expect(wrapper.find('[role="treegrid"]').exists()).toBe(false))
    await view(en['tree.viewTree']).trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[role="treegrid"]').exists()).toBe(true))
    expect(wrapper.get('[data-test="working-copy-filter"]').attributes('aria-pressed')).toBe('false')
  })

  it('says so when no entry has a working copy', async () => {
    const { wrapper, filter } = await mounted([])
    await filter()
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['workingCopy.filterEmpty.title']))
  })
})
