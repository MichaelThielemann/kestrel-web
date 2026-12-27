import { computed, nextTick } from 'vue'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery } from 'h3'
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest'
import type { AdminSchema, ListPage } from '#kestrel-admin/types/api'
import type { SerializedCollection } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import CollectionList from './CollectionList.vue'

const notes: SerializedCollection = {
  name: 'notes',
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
  fields: { title: { type: 'text', required: true, unique: false, localized: false, label: 'Title' } },
  fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
}
const capabilities: AdminSchema['collections'][number]['capabilities'] = {
  listAll: { method: 'GET', path: '/admin/notes' },
  listWorkingCopies: { method: 'GET', path: '/admin/notes/working-copies' },
  readAny: { method: 'GET', path: '/admin/notes/:id' },
  update: { method: 'PATCH', path: '/notes/:id' },
  delete: { method: 'DELETE', path: '/notes/:id' },
}
const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [{ ...notes, capabilities }],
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

const row = (n: number, copy: boolean) => ({
  id: `n${n}`,
  title: `Note ${n}`,
  updatedAt: 1,
  ...(copy ? { _workingCopy: true } : {}),
})
const LOST = 57

describe('searching a list', () => {
  let copyReads: { offset: number; limit: number }[] = []
  let gate: Promise<void> | null = null

  beforeEach(() => {
    copyReads = []
    gate = null
    const slice = (event: Parameters<typeof getQuery>[0]) => {
      const { offset, limit } = getQuery(event)
      return { offset: Number(offset ?? 0), limit: Number(limit ?? 25) }
    }
    onTestFinished(
      registerEndpoint('/api/admin/notes', {
        method: 'GET',
        handler: (event): ListPage<unknown> => {
          const { offset, limit } = slice(event)
          return {
            items: Array.from({ length: 160 }, (_, n) => row(n, false)).slice(offset, offset + limit),
            total: 160,
          }
        },
      }),
    )
    onTestFinished(
      registerEndpoint('/api/admin/notes/working-copies', {
        method: 'GET',
        handler: async (event): Promise<ListPage<unknown>> => {
          const { offset, limit } = slice(event)
          copyReads.push({ offset, limit })
          await gate
          return {
            items: Array.from({ length: 130 }, (_, n) => n)
              .slice(offset, offset + limit)
              .filter((n) => n !== LOST)
              .map((n) => row(n, true)),
            total: 130,
          }
        },
      }),
    )
  })

  async function mounted(locale?: string) {
    const wrapper = await mountSuspended(CollectionList, {
      props: { schema: notes, ...(locale === undefined ? {} : { locale }) },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const search = async (text: string) => {
      await wrapper.get('input[type="search"]').setValue(text)
      await nextTick()
    }
    const choose = (n: number) => wrapper.get(`tbody tr:nth-child(${n}) input[type="checkbox"]`).setValue(true)
    return {
      wrapper,
      search,
      choose,
      spoken: () => wrapper.get('.list__sr-status').text(),
      chosen: () => wrapper.findAll('tbody input:checked').length,
      names: () => wrapper.findAll('tbody .record-name').map((name) => name.text()),
    }
  }

  it('drops the selection when the text changes, says so, and then says how many entries match', async () => {
    const { wrapper, search, choose, spoken, chosen } = await mounted()
    await choose(1)
    expect(spoken()).toBe('1 selected')
    await search('note 2')
    expect(chosen()).toBe(0)
    expect(wrapper.find('[role="toolbar"]').exists()).toBe(false)
    expect(spoken()).toBe(en['media.selection.cleared'])
    await expect.poll(spoken, { timeout: 5000 }).toBe('11 matches across all pages')

    await choose(1)
    await search('  Note 2 ')
    expect(chosen()).toBe(1)
  }, 15_000)

  it('says how many entries match also where the list has one page only', async () => {
    onTestFinished(
      registerEndpoint('/api/admin/notes', {
        method: 'GET',
        handler: (): ListPage<unknown> => ({ items: Array.from({ length: 12 }, (_, n) => row(n, false)), total: 12 }),
      }),
    )
    const { search, spoken } = await mounted()
    await expect.poll(spoken, { timeout: 5000 }).toBe('12 results')
    await search('note 1')
    await expect.poll(spoken, { timeout: 5000 }).toBe('3 matches')
    await search('note 11')
    await expect.poll(spoken, { timeout: 5000 }).toBe('1 match')
    await search('')
    await expect.poll(spoken, { timeout: 5000 }).toBe('12 results')
  }, 25_000)

  it('says that only this page was searched where the others cannot be read', async () => {
    onTestFinished(
      registerEndpoint('/api/admin/notes', {
        method: 'GET',
        handler: (event): ListPage<unknown> => {
          const { limit } = getQuery(event)
          if (Number(limit) > 25) throw new Error('away')
          return { items: Array.from({ length: 25 }, (_, n) => row(n, false)), total: 160 }
        },
      }),
    )
    const { search, spoken } = await mounted()
    await search('note 2')
    await expect.poll(spoken, { timeout: 5000 }).toBe('6 matches on this page')
  }, 15_000)

  it('drops the selection at once when only entries with a working copy are wanted', async () => {
    const { wrapper, choose, spoken, chosen } = await mounted()
    await choose(1)
    let answer = () => {}
    gate = new Promise((resolve) => {
      answer = resolve
    })
    await wrapper.get('[data-test="working-copy-filter"]').trigger('click')
    expect(chosen()).toBe(0)
    expect(spoken()).toBe(en['media.selection.cleared'])
    answer()
    await expect.poll(spoken, { timeout: 5000 }).toBe('130 results')
  }, 15_000)

  it('finds only entries with a working copy while the list shows those alone, each of them once', async () => {
    const { wrapper, search, spoken, names } = await mounted()
    await wrapper.get('[data-test="working-copy-filter"]').trigger('click')
    await expect.poll(spoken, { timeout: 5000 }).toBe('130 results')
    copyReads = []
    await search('note 1')
    await expect.poll(spoken, { timeout: 5000 }).toBe('41 matches across all pages')
    expect(copyReads[0]).toEqual({ limit: 100, offset: 0 })
    expect(names()).toEqual(
      [1, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, ...Array.from({ length: 30 }, (_, n) => 100 + n)].map(
        (n) => `Note ${n}`,
      ),
    )
  }, 15_000)

  it('asks for no more entries at once than the route of the working copies serves, so that no page is left out', async () => {
    schema.collections[0]!.capabilities = {
      ...capabilities,
      list: { method: 'GET', path: '/notes', maxLimit: 200 },
      listWorkingCopies: { method: 'GET', path: '/admin/notes/working-copies', maxLimit: 100 },
    }
    onTestFinished(() => {
      schema.collections[0]!.capabilities = capabilities
    })
    const { wrapper, spoken, names } = await mounted()
    await useRouter().replace({ query: { perPage: 200 } })
    onTestFinished(async () => {
      await useRouter().replace({ query: {} })
    })
    await expect.poll(() => names().length, { timeout: 5000 }).toBe(160)
    await wrapper.get('[data-test="working-copy-filter"]').trigger('click')
    await expect.poll(spoken, { timeout: 5000 }).toBe('130 results')
    expect(copyReads).toEqual([{ limit: 100, offset: 0 }])
    expect(wrapper.get('.list__page').text()).toBe('Page 1 of 2 · 130 total')
  }, 15_000)

  it('names an entry without a title in this language by its own title in the primary one, also where only working copies are listed', async () => {
    schema.locales = { all: ['en', 'de'], primary: 'en', prefixPrimary: false }
    onTestFinished(() => {
      schema.locales = { all: ['en'], primary: 'en', prefixPrimary: false }
    })
    onTestFinished(
      registerEndpoint('/api/admin/notes/working-copies', {
        method: 'GET',
        handler: (): ListPage<unknown> => ({ items: [{ ...row(90, true), title: null }, row(91, true)], total: 2 }),
      }),
    )
    const read: unknown[] = []
    onTestFinished(
      registerEndpoint('/api/admin/notes/n90', {
        method: 'GET',
        handler: (event) => {
          read.push(getQuery(event))
          return row(90, true)
        },
      }),
    )
    const { wrapper, spoken, names } = await mounted('de')
    await wrapper.get('[data-test="working-copy-filter"]').trigger('click')
    await expect.poll(spoken, { timeout: 5000 }).toBe('2 results')
    await expect.poll(names, { timeout: 5000 }).toEqual(['Note 90', 'Note 91'])
    expect(read).toEqual([{ locale: 'en' }])
  }, 15_000)
})
