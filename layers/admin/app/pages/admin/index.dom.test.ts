import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema, ListPage } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../../composables/useSchema'
import { useAdminLang } from '../../composables/useAdminLang'
import DashboardPage from './index.vue'

const pagesCollection: AdminSchema['collections'][number] = {
  name: 'pages',
  mode: 'multi',
  translatable: true,
  routed: true,
  published: true,
  hasSlug: true,
  seo: false,
  status: true,
  layoutField: false,
  blocks: { enabled: false },
  editor: 'fields',
  nav: true,
  placement: 'rail',
  fields: {},
  fieldLayout: [],
  workflow: { field: 'status', live: 'published', draft: 'draft' },
  capabilities: {
    listAll: { method: 'GET', path: '/admin/pages' },
    update: { method: 'PATCH', path: '/pages/:id' },
  },
}

const authorSchema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [pagesCollection],
  features: [],
  capabilities: {},
}

describe('admin dashboard for a role without users.manage', () => {
  const unregisterAll: (() => void)[] = []

  beforeEach(async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => authorSchema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: (): ListPage<unknown> => ({ items: [], total: 3 }),
      }),
    )
    await useSchema().load()
  })

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it('hides the users card and keeps the pages card, listed and counted', async () => {
    const wrapper = await mountSuspended(DashboardPage)

    expect(wrapper.text()).not.toContain(en['users.title'])
    expect(wrapper.text()).toContain('Pages')
    wrapper.unmount()
  })

  it('puts no sentence beside the page title', async () => {
    const wrapper = await mountSuspended(DashboardPage)

    expect(wrapper.find('h1.admin-bar__title').exists()).toBe(true)
    expect(wrapper.find('.admin-bar__context').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows a tile label as written and follows a language switch without remounting', async () => {
    useSchema().clear()
    const events: AdminSchema['collections'][number] = {
      ...pagesCollection,
      name: 'events',
      label: { plural: { en: 'Dates and events', de: 'Termine und Veranstaltungen' } },
      capabilities: { listAll: { method: 'GET', path: '/admin/events' } },
    }
    const blogPosts: AdminSchema['collections'][number] = {
      ...pagesCollection,
      name: 'blog_posts',
      capabilities: { listAll: { method: 'GET', path: '/admin/blog_posts' } },
    }
    unregisterAll.push(
      registerEndpoint('/api/admin/schema', {
        method: 'GET',
        handler: () => ({ ...authorSchema, collections: [events, blogPosts] }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/events', {
        method: 'GET',
        handler: (): ListPage<unknown> => ({ items: [], total: 1 }),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/blog_posts', {
        method: 'GET',
        handler: (): ListPage<unknown> => ({ items: [], total: 1 }),
      }),
    )
    await useSchema().load()
    const lang = useAdminLang()
    lang.value = 'en'

    const wrapper = await mountSuspended(DashboardPage)
    const names = () => wrapper.findAll('.ui-stat__label').map((n) => n.text())
    expect(names()).toEqual(['Dates and events', 'Blog posts'])

    try {
      lang.value = 'de'
      await vi.waitFor(() => expect(names()).toEqual(['Termine und Veranstaltungen', 'Blog posts']))
    } finally {
      lang.value = 'en'
      wrapper.unmount()
    }
  })

  it('names the tab after the view', async () => {
    const wrapper = await mountSuspended(DashboardPage)
    await vi.waitFor(() => expect(document.title).toBe('Dashboard'))
    wrapper.unmount()
  })

  it('never renders the delivery alert without the eventsDeliveryStatus capability', async () => {
    const wrapper = await mountSuspended(DashboardPage)

    expect(wrapper.find('.dash__alert').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('admin dashboard empty state', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it('tells a role with no verb on any collection that nothing is available, not to define one', async () => {
    const invisibleSchema: AdminSchema = {
      locales: { all: ['en'], primary: 'en', prefixPrimary: false },
      collections: [{ ...pagesCollection, capabilities: {} }],
      features: [],
      capabilities: {},
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => invisibleSchema }))
    await useSchema().load()

    const wrapper = await mountSuspended(DashboardPage)

    expect(wrapper.text()).toContain(en['dash.empty.unavailable.title'])
    expect(wrapper.text()).toContain(en['capability.unavailable'])
    expect(wrapper.text()).not.toContain(en['dash.empty.title'])
    wrapper.unmount()
  })

  it('tells a role with no collections defined at all to define one', async () => {
    const emptySchema: AdminSchema = {
      locales: { all: ['en'], primary: 'en', prefixPrimary: false },
      collections: [],
      features: [],
      capabilities: {},
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => emptySchema }))
    await useSchema().load()

    const wrapper = await mountSuspended(DashboardPage)

    expect(wrapper.text()).toContain(en['dash.empty.title'])
    expect(wrapper.text()).not.toContain(en['dash.empty.unavailable.title'])
    wrapper.unmount()
  })
})

describe('admin dashboard replication hint', () => {
  const unregisterAll: (() => void)[] = []
  const withReplication: AdminSchema = {
    ...authorSchema,
    capabilities: { replicationStatus: { method: 'GET', path: '/admin/replication/status' } },
  }
  const status = {
    generation: '3',
    lineage: 1,
    shippedFrames: 42,
    lastSyncAt: null,
    lastSnapshotAt: null,
    lastCheckpointAt: null,
    walBytes: 0,
    pendingRestore: null,
  }

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
    clearNuxtState(['kestrel-admin-system-answers', 'kestrel-admin-system-order'])
  })

  async function mountWith(schema: AdminSchema, body: unknown) {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: (): ListPage<unknown> => ({ items: [], total: 3 }),
      }),
    )
    unregisterAll.push(registerEndpoint('/api/admin/replication/status', { method: 'GET', handler: () => body }))
    await useSchema().load()
    return mountSuspended(DashboardPage)
  }

  it('shows the hint with a link to System › Replication when the status carries a note', async () => {
    const wrapper = await mountWith(withReplication, { ...status, note: 'replication/sqlite: a restore is prepared' })

    const alert = wrapper.get('.dash-replication')
    expect(alert.get('a').attributes('href')).toBe('/admin/system?tab=replication')
    expect(alert.text()).toContain(en['replication.noteTitle_one'])
    expect(alert.text()).toContain('a restore is prepared')
    wrapper.unmount()
  })

  it('shows nothing when the note is null or missing', async () => {
    for (const body of [{ ...status, note: null }, status]) {
      const wrapper = await mountWith(withReplication, body)
      expect(wrapper.find('.dash__alert').exists()).toBe(false)
      wrapper.unmount()
      unregisterAll.splice(0).forEach((unregister) => unregister())
    }
  })

  it('shows nothing without the replicationStatus capability, even if the endpoint would answer a note', async () => {
    const wrapper = await mountWith(authorSchema, { ...status, note: 'replication/sqlite: a restore is prepared' })

    expect(wrapper.find('.dash__alert').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('admin dashboard notice for pending content migrations', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
    clearNuxtState(['kestrel-admin-system-answers', 'kestrel-admin-system-order'])
  })

  async function dashboard(pending: number, granted = true) {
    const schema: AdminSchema = {
      ...authorSchema,
      collections: [],
      capabilities: granted ? { listMigrations: { method: 'GET', path: '/admin/migrations' } } : {},
    }
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(
      registerEndpoint('/api/admin/migrations', {
        method: 'GET',
        handler: () => ({
          applied: [],
          pending: Array.from({ length: pending }, (_, i) => ({ collection: 'pages', version: i + 1 })),
        }),
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(DashboardPage)
    await flushPromises()
    return wrapper
  }

  it('links the number of pending migrations to System › Migrations', async () => {
    const wrapper = await dashboard(2)
    await vi.waitFor(() => expect(wrapper.find('a.dash__alert').exists()).toBe(true))
    const link = wrapper.get('a.dash__alert')
    expect(link.attributes('href')).toBe('/admin/system?tab=migrations')
    expect(link.text()).toBe(en['migrations.dashPending_other'].replace('{n}', '2'))
    wrapper.unmount()
  })

  it('says one migration in the singular', async () => {
    const wrapper = await dashboard(1)
    await vi.waitFor(() => expect(wrapper.find('a.dash__alert').exists()).toBe(true))
    expect(wrapper.get('a.dash__alert').text()).toBe(en['migrations.dashPending_one'])
    wrapper.unmount()
  })

  it('shows no notice while nothing is pending', async () => {
    const wrapper = await dashboard(0)
    expect(wrapper.find('.dash__alert').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows no notice without the right to list migrations', async () => {
    const wrapper = await dashboard(2, false)
    expect(wrapper.find('.dash__alert').exists()).toBe(false)
    wrapper.unmount()
  })
})
