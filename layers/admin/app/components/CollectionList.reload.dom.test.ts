import { computed, nextTick } from 'vue'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getHeader } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from 'vitest'
import type { AdminSchema, BulkJob, ListPage } from '#kestrel-admin/types/api'
import type { SerializedCollection } from '#kestrel-admin/types/kestrel'
import { clearBulkJobs, useBulkJobs } from '../composables/useBulkJobs'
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
const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [
    {
      ...notes,
      capabilities: {
        listAll: { method: 'GET', path: '/admin/notes' },
        update: { method: 'PATCH', path: '/notes/:id' },
        delete: { method: 'DELETE', path: '/notes/:id' },
      },
    },
  ],
  features: [],
  capabilities: { listBulkJobs: { method: 'GET', path: '/admin/bulk-jobs' } },
}
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  refresh: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const job: BulkJob = {
  id: 'j1',
  action: 'delete',
  collection: 'notes',
  body: {},
  query: {},
  total: 30,
  done: 0,
  failed: 0,
  open: 30,
  retryable: 0,
  state: 'running',
}

describe('the list while a job works on its entries', () => {
  let titles: string[] = []
  let reads: (string | undefined)[] = []
  let gate: Promise<void> | null = null

  beforeEach(() => {
    titles = ['One', 'Two', 'Three']
    reads = []
    gate = null
    onTestFinished(
      registerEndpoint('/api/admin/notes', {
        method: 'GET',
        handler: async (event): Promise<ListPage<unknown>> => {
          reads.push(getHeader(event, 'x-kestrel-background'))
          const now = titles
          await gate
          return { items: now.map((title) => ({ id: title, title, updatedAt: 1 })), total: now.length }
        },
      }),
    )
  })
  afterEach(clearBulkJobs)

  async function mounted() {
    const wrapper = await mountSuspended(CollectionList, { props: { schema: notes }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    return { wrapper, names: () => wrapper.findAll('tbody .record-name').map((name) => name.text()) }
  }

  it('reads its page again in the background as entries are done, and focus goes to the next row when its own is gone', async () => {
    const { wrapper, names } = await mounted()
    useBulkJobs().note(job)
    await nextTick()
    wrapper.get<HTMLElement>('tbody [aria-label="Delete Two"]').element.focus()

    titles = ['One', 'Three']
    useBulkJobs().note({ ...job, done: 1, open: 29 })
    await expect.poll(names).toEqual(['One', 'Three'])

    await expect.poll(() => document.activeElement?.closest('tr')?.textContent).toContain('Three')
    expect(reads).toEqual([undefined, '1'])
  })

  it('leaves the rows alone while some are chosen, and catches up afterwards', async () => {
    const { wrapper, names } = await mounted()
    useBulkJobs().note(job)
    await wrapper.get('tbody input[type="checkbox"]').setValue(true)

    titles = ['One']
    useBulkJobs().note({ ...job, state: 'finished', done: 30, open: 0, expiresAt: 5 })
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(names()).toEqual(['One', 'Two', 'Three'])

    await wrapper.get('tbody input[type="checkbox"]').setValue(false)
    await expect.poll(names).toEqual(['One'])
  })

  it('keeps a row that is chosen while a reload is under way, and catches up afterwards', async () => {
    const { wrapper, names } = await mounted()
    useBulkJobs().note(job)
    await nextTick()
    let answer = () => {}
    gate = new Promise((resolve) => {
      answer = resolve
    })
    titles = ['One', 'Three']
    useBulkJobs().note({ ...job, state: 'finished', done: 30, open: 0, expiresAt: 5 })
    await expect.poll(() => reads).toHaveLength(2)
    const box = wrapper.get<HTMLInputElement>('tbody tr:nth-child(2) input[type="checkbox"]')
    await box.setValue(true)
    answer()
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(names()).toEqual(['One', 'Two', 'Three'])

    await box.setValue(false)
    await expect.poll(names, { timeout: 8000 }).toEqual(['One', 'Three'])
  }, 15_000)
})
