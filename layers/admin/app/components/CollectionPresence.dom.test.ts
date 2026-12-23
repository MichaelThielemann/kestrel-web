import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema, PageTreeNode } from '#kestrel-admin/types/api'
import { useSchema } from '../composables/useSchema'
import DashboardPage from '../pages/admin/index.vue'
import CollectionListTable from './CollectionListTable.vue'
import CollectionTree from './CollectionTree.vue'

const collection: AdminSchema['collections'][number] = {
  name: 'pages', mode: 'multi', translatable: true, routed: true, published: true, hasSlug: true, seo: false, status: false, layoutField: false,
  blocks: { enabled: false }, editor: 'fields', nav: true, placement: 'rail', fields: {}, fieldLayout: [],
  capabilities: { tree: { method: 'GET', path: '/admin/pages/tree' }, readAny: { method: 'GET', path: '/admin/pages/:id' }, peekPresence: { method: 'GET', path: '/admin/presence/pages' } },
}

const settings: AdminSchema['collections'][number] = {
  ...collection, name: 'settings', mode: 'single', placement: 'system', routed: false,
  capabilities: { get: { method: 'GET', path: '/settings' }, peekPresence: { method: 'GET', path: '/admin/presence/settings' } },
}

function schema(collections: AdminSchema['collections']): AdminSchema {
  return { locales: { all: ['de'], primary: 'de', prefixPrimary: false }, collections, features: [], capabilities: {} }
}

const tree: PageTreeNode[] = [{ id: 'p1', parent: null, label: 'Kontakt', paths: { de: '/kontakt' }, live: { de: true } }]

const listProps = {
  columns: [{ key: 'title' as const, labelKey: 'list.col.title', sortable: true }],
  collection: 'pages', localeQuery: '', locale: 'de', primaryLocale: 'de', sort: '', busy: false,
  selected: new Set<string>(), allSelected: false, headerIndeterminate: false, statusChoices: [],
  rows: [{ id: 'p1', title: 'Kontakt', _translations: { de: true } }, { id: 'p2', title: 'Start', _translations: { de: true } }],
}

function stubMatchMedia() {
  window.matchMedia = (media: string): MediaQueryList => ({ matches: false, media, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false })
}

describe('the presence marks of lists', () => {
  const unregisterAll: (() => void)[] = []
  const asked: unknown[] = []

  beforeEach(() => {
    stubMatchMedia()
    asked.length = 0
  })

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
    sessionStorage.clear()
  })

  async function load(collections: AdminSchema['collections']) {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema(collections) }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => tree }))
    unregisterAll.push(registerEndpoint('/api/admin/presence/pages', { method: 'GET', handler: (event) => {
      asked.push(getQuery(event).ids)
      return { present: { p1: ['Ada'], p2: [] } }
    } }))
    unregisterAll.push(registerEndpoint('/api/admin/presence/settings', { method: 'GET', handler: () => ({ present: { '': ['Grace'] } }) }))
    await useSchema().load()
  }

  const without = (entry: AdminSchema['collections'][number]) => ({ ...entry, capabilities: Object.fromEntries(Object.entries(entry.capabilities ?? {}).filter(([verb]) => verb !== 'peekPresence')) })

  it('stands in the actions of each list row and names who is editing the marked one', async () => {
    await load([collection])
    const wrapper = await mountSuspended(CollectionListTable, { props: listProps, attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.find('.presence-mark button').exists()).toBe(true))
    const slots = wrapper.findAll('tbody tr .ui-table__actions > .presence-mark')
    expect(slots).toHaveLength(2)
    expect(slots[0]!.get('button').attributes('aria-label')).toBe('Being edited by Ada')
    expect(slots[1]!.find('button').exists()).toBe(false)
    expect(asked).toEqual(['p1,p2'])
    wrapper.unmount()
  })

  it('stands in the actions of a tree row and follows its tab order', async () => {
    await load([collection])
    const wrapper = await mountSuspended(CollectionTree, { props: { collection: 'pages', locale: 'de', localeQuery: '', label: 'Pages', liveLabel: 'Published', busy: false }, attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.find('.collection-tree__actions .presence-mark button').exists()).toBe(true))
    expect(wrapper.get('.presence-mark button').attributes('tabindex')).toBe('0')
    wrapper.unmount()
  })

  it('stands on the overview card of a single collection only', async () => {
    await load([collection, settings])
    const wrapper = await mountSuspended(DashboardPage, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.find('.presence-mark button').exists()).toBe(true))
    expect(wrapper.findAll('.presence-mark')).toHaveLength(1)
    expect(wrapper.get('.presence-mark button').attributes('aria-label')).toBe('Being edited by Grace')
    expect(wrapper.get('.presence-mark').element.closest('a')).toBeNull()
    wrapper.unmount()
  })

  it('takes no room and asks nothing where the account may not peek', async () => {
    await load([without(collection)])
    const wrapper = await mountSuspended(CollectionListTable, { props: listProps, attachTo: document.body })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(wrapper.find('.presence-mark').exists()).toBe(false)
    expect(asked).toEqual([])
    wrapper.unmount()
  })
})
