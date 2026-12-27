import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, PageTreeNode } from '#kestrel-admin/types/api'
import { useSchema } from '../composables/useSchema'
import CollectionTree from './CollectionTree.vue'
import { keyboardFocus } from '../utils/__fixtures__/keyboard-focus'

const schema: AdminSchema = {
  locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {},
}

const tree: PageTreeNode[] = [
  {
    id: 'about',
    parent: null,
    missingAbove: null,
    label: 'Über uns',
    paths: { de: '/ueber-uns', en: '/en/about-us' },
    live: { de: true, en: true },
  },
  {
    id: 'team',
    parent: 'about',
    missingAbove: null,
    label: 'Team',
    paths: { de: '/ueber-uns/team', en: null },
    live: { de: false, en: false },
  },
  {
    id: 'contact',
    parent: null,
    missingAbove: null,
    label: 'Kontakt',
    paths: { de: '/kontakt', en: null },
    live: { de: true, en: false },
  },
]

function withTree(): AdminSchema {
  return {
    ...schema,
    collections: [
      {
        name: 'pages',
        mode: 'multi',
        translatable: true,
        routed: true,
        published: true,
        hasSlug: true,
        seo: false,
        status: false,
        layoutField: false,
        blocks: { enabled: false },
        editor: 'fields',
        nav: true,
        placement: 'rail',
        fields: {},
        capabilities: {
          tree: { method: 'GET', path: '/admin/pages/tree' },
          readAny: { method: 'GET', path: '/admin/pages/:id' },
          delete: { method: 'DELETE', path: '/pages/:id' },
        },
      },
    ],
  }
}

function withListAll(): AdminSchema {
  const base = withTree()
  return {
    ...base,
    collections: base.collections.map((collection) => ({
      ...collection,
      capabilities: { ...collection.capabilities, listAll: { method: 'GET', path: '/admin/pages' } },
    })),
  }
}

function stubMatchMedia(matches: boolean) {
  window.matchMedia = (media: string): MediaQueryList => ({
    matches,
    media,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
}

describe('CollectionTree', () => {
  const unregisterAll: (() => void)[] = []

  beforeEach(() => stubMatchMedia(false))

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
    sessionStorage.clear()
  })

  async function mounted(locale = 'de') {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withTree }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => tree }))
    await useSchema().load()
    const wrapper = await mountSuspended(CollectionTree, {
      props: { collection: 'pages', locale, localeQuery: '', label: 'Seiten', liveLabel: 'Published', busy: false },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.findAll('[aria-level]').length).toBeGreaterThan(0))
    return wrapper
  }

  const labels = (wrapper: Awaited<ReturnType<typeof mounted>>) =>
    wrapper.findAll('[aria-level]').map((item) => item.find('.collection-tree__label').text())

  it("shows top-level pages sorted by label, a parent collapsed with aria-expanded, and each page's path", async () => {
    const wrapper = await mounted()
    expect(labels(wrapper)).toEqual(['Kontakt', 'Über uns'])
    const about = wrapper.findAll('[aria-level]')[1]!
    expect(about.attributes('aria-expanded')).toBe('false')
    expect(about.attributes('aria-level')).toBe('1')
    expect(wrapper.findAll('[aria-level]')[0]!.attributes('aria-expanded')).toBeUndefined()
    expect(about.find('.collection-tree__path').text()).toBe('/ueber-uns')
    expect(wrapper.get('table').attributes('role')).toBe('treegrid')
    expect(
      wrapper
        .findAll('[aria-level]')
        .map((row) => [
          row.attributes('aria-posinset'),
          row.attributes('aria-setsize'),
          row.attributes('aria-selected'),
        ]),
    ).toEqual([
      ['1', '2', undefined],
      ['2', '2', undefined],
    ])
    expect(about.find('.collection-tree__badge').text()).toBe('Published')
    wrapper.unmount()
  })

  it('shows "no path" for a page without a path in the list locale instead of another locale\'s path', async () => {
    const wrapper = await mounted('en')
    const about = () =>
      wrapper.findAll('[aria-level]').find((row) => row.find('.collection-tree__label').text() === 'Über uns')!
    await about().trigger('keydown', { key: 'ArrowRight' })
    const pathOfRow = (label: string) =>
      wrapper
        .findAll('[aria-level]')
        .find((row) => row.find('.collection-tree__label').text() === label)!
        .find('.collection-tree__path')
        .text()
    expect(pathOfRow('Über uns')).toBe('/en/about-us')
    expect(pathOfRow('Team')).not.toContain('/ueber-uns')
    expect(pathOfRow('Kontakt')).not.toContain('/kontakt')
    expect(pathOfRow('Team')).toBe(pathOfRow('Kontakt'))
    wrapper.unmount()
  })

  it("shows the titles of the list locale and marks a page shown with the primary locale's title", async () => {
    const titles: Record<string, Record<string, string | null>> = {
      en: { about: 'About us', team: null, contact: null },
    }
    const queried: unknown[] = []
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withListAll }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => tree }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: (event) => {
          const query = getQuery(event)
          queried.push(query.locale)
          const byId = titles[String(query.locale)] ?? {}
          return { items: Object.entries(byId).map(([id, title]) => ({ id, title })), total: Object.keys(byId).length }
        },
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'en',
        localeQuery: '',
        label: 'Pages',
        liveLabel: 'Published',
        busy: false,
      },
      attachTo: document.body,
    })

    await vi.waitFor(() => expect(labels(wrapper)).toEqual(['About us', 'Kontakt']))
    const rows = wrapper.findAll('[aria-level]')
    expect(rows[0]!.find('.title-locale').exists()).toBe(false)
    const fallback = rows[1]!.get('.title-locale')
    expect(fallback.text()).toBe('DE')
    expect(fallback.attributes('title')).toBeUndefined()
    expect(fallback.attributes('tabindex')).toBe('0')
    await keyboardFocus(fallback)
    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain(en['list.missingTranslation']),
    )
    expect(queried).toEqual(['en'])
    wrapper.unmount()
  })

  it('marks a page whose parent page is deleted', async () => {
    const team: PageTreeNode[] = [
      {
        id: 'team',
        parent: null,
        missingAbove: { type: 'pages', id: 'gone' },
        label: 'Team',
        paths: { de: null, en: null },
        live: { de: false, en: false },
      },
    ]
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withListAll }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => team }))
    await useSchema().load()
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'en',
        localeQuery: '',
        label: 'Pages',
        liveLabel: 'Published',
        busy: false,
      },
    })
    await vi.waitFor(() => expect(wrapper.get('.orphan-mark').text()).toBe(en['list.orphan']))
    wrapper.unmount()
  })

  it('tells an emptied title from a missing translation, also where the translated page has no path', async () => {
    const team: PageTreeNode[] = [
      {
        id: 'team',
        parent: null,
        missingAbove: null,
        label: 'Team',
        paths: { de: '/team', en: null },
        live: { de: true, en: false },
      },
    ]
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withListAll }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => team }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: () => ({ items: [{ id: 'team', title: '', _translations: { de: true, en: true } }], total: 1 }),
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'en',
        localeQuery: '',
        label: 'Pages',
        liveLabel: 'Published',
        busy: false,
      },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.find('.title-locale').exists()).toBe(true))
    expect(labels(wrapper)).toEqual(['Team'])
    await keyboardFocus(wrapper.get('.title-locale'))
    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain(en['list.emptyTitle']),
    )
    wrapper.unmount()
  })

  it('says in words that a page without a title in any language has no translation', async () => {
    const id = '3f2b7c1e-9a44-4d1e-8c55-0a1b2c3d4e5f'
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withListAll }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/tree', {
        method: 'GET',
        handler: () => [
          {
            id,
            parent: null,
            missingAbove: null,
            label: id,
            paths: { de: '/leer', en: null },
            live: { de: true, en: false },
          },
          tree[0],
        ],
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: () => ({
          items: [
            { id, title: null, _translations: { de: true, en: false } },
            { id: 'about', title: 'About us', _translations: { de: true, en: true } },
          ],
          total: 2,
        }),
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'en',
        localeQuery: '',
        label: 'Pages',
        liveLabel: 'Published',
        busy: false,
      },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(labels(wrapper)).toContain('About us'))
    const said = wrapper
      .findAll('[aria-level]')
      .map((row) => [
        row.get('.collection-tree__label').text(),
        row.find('.title-locale__missing').exists() && row.get('.title-locale__missing').text(),
      ])
    expect(said).toEqual(
      expect.arrayContaining([
        [en['common.untitled'], en['list.noTranslation']],
        ['About us', false],
      ]),
    )
    expect(wrapper.find('.title-locale').exists()).toBe(false)
    expect(wrapper.findAll('.collection-tree__unknown').map((dash) => dash.attributes('tabindex'))).not.toContain(
      undefined,
    )
    expect(new Set(wrapper.findAll('[aria-level]').map((row) => row.findAll('[tabindex="0"]').length > 0)).size).toBe(2)
    wrapper.unmount()
  })

  it('names no language beside a page that has no title in any', async () => {
    const id = '3f2b7c1e-9a44-4d1e-8c55-0a1b2c3d4e5f'
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withListAll }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/tree', {
        method: 'GET',
        handler: () => [
          {
            id,
            parent: null,
            missingAbove: null,
            label: id,
            paths: { de: '/leer', en: '/en/empty' },
            live: { de: true, en: false },
          },
          tree[0],
        ],
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: () => ({
          items: [
            { id, title: '' },
            { id: 'about', title: 'About us' },
          ],
          total: 2,
        }),
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'en',
        localeQuery: '',
        label: 'Pages',
        liveLabel: 'Published',
        busy: false,
      },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(labels(wrapper)).toContain('About us'))
    expect(labels(wrapper)).toContain(en['common.untitled'])
    expect(wrapper.find('.title-locale').exists()).toBe(false)
    expect(wrapper.find('.title-locale__missing').exists()).toBe(false)
    wrapper.unmount()
  })

  it('asks for no titles in the primary locale', async () => {
    let asked = 0
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withListAll }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => tree }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: () => {
          asked++
          return { items: [], total: 0 }
        },
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'de',
        localeQuery: '',
        label: 'Seiten',
        liveLabel: 'Published',
        busy: false,
      },
      attachTo: document.body,
    })

    await vi.waitFor(() => expect(labels(wrapper)).toEqual(['Kontakt', 'Über uns']))
    expect(wrapper.find('.title-locale').exists()).toBe(false)
    expect(asked).toBe(0)
    wrapper.unmount()
  })

  it('expands with ArrowRight, moves into the child, and collapses back with ArrowLeft', async () => {
    const wrapper = await mounted()
    const about = () => wrapper.findAll('[aria-level]')[1]!
    await about().trigger('keydown', { key: 'ArrowRight' })
    expect(about().attributes('aria-expanded')).toBe('true')
    expect(labels(wrapper)).toEqual(['Kontakt', 'Über uns', 'Team'])
    expect(wrapper.findAll('[aria-level]')[2]!.attributes('aria-level')).toBe('2')

    await about().trigger('keydown', { key: 'ArrowRight' })
    await vi.waitFor(() => expect(document.activeElement?.textContent).toContain('Team'))

    await wrapper.findAll('[aria-level]')[2]!.trigger('keydown', { key: 'ArrowLeft' })
    await vi.waitFor(() => expect(document.activeElement?.textContent).toContain('Über uns'))
    await about().trigger('keydown', { key: 'ArrowLeft' })
    expect(about().attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('moves focus with the arrow keys, Home and End, keeping one row in the tab order', async () => {
    const wrapper = await mounted()
    const items = () => wrapper.findAll('[aria-level]')
    expect(items().map((item) => item.attributes('tabindex'))).toEqual(['0', '-1'])
    await items()[0]!.trigger('keydown', { key: 'End' })
    await vi.waitFor(() => expect(document.activeElement?.textContent).toContain('Über uns'))
    expect(items().map((item) => item.attributes('tabindex'))).toEqual(['-1', '0'])
    await items()[1]!.trigger('keydown', { key: 'Home' })
    await vi.waitFor(() => expect(document.activeElement?.textContent).toContain('Kontakt'))
    await items()[0]!.trigger('keydown', { key: 'ArrowDown' })
    await vi.waitFor(() => expect(document.activeElement?.textContent).toContain('Über uns'))
    wrapper.unmount()
  })

  it('locks the deletion with its reason and keeps one tab stop in the tree', async () => {
    const wrapper = await mounted()
    const deleteBlocked = 'This account does not see when this was last saved.'
    await wrapper.setProps({ deleteBlocked })
    const hints = wrapper.findAll('.ui-disabled-hint')
    expect(hints.map((hint) => hint.get('button').attributes('disabled'))).toEqual(['', ''])
    expect(hints.map((hint) => hint.attributes('tabindex')).toSorted()).toEqual(['-1', '0'])
    await keyboardFocus(wrapper.get('.ui-disabled-hint[tabindex="0"]'))
    await vi.waitFor(() => expect(document.querySelector('.ui-tooltip')?.textContent).toContain(deleteBlocked))
    wrapper.unmount()
  })

  it("shows a subpage that is not published as such, and deletes a page through the list's own delete", async () => {
    const wrapper = await mounted()
    await wrapper.findAll('[aria-level]')[1]!.trigger('keydown', { key: 'ArrowRight' })
    const team = wrapper.findAll('[aria-level]')[2]!
    expect(team.attributes('aria-posinset')).toBe('1')
    expect(team.attributes('aria-setsize')).toBe('1')
    expect(team.find('.collection-tree__badge').text()).toBe('Not published')
    await team.get('button[aria-label="Delete Team"]').trigger('click')
    expect(wrapper.emitted('delete')).toEqual([[['team'], 'Team']])
    wrapper.unmount()
  })

  it('offers a duplicate button on a row only when the list allows it, and asks the list to duplicate that page', async () => {
    const first = await mounted()
    expect(first.find('button[aria-label="Duplicate Kontakt"]').exists()).toBe(false)
    first.unmount()

    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withTree }))
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'de',
        localeQuery: '',
        label: 'Seiten',
        liveLabel: 'Published',
        busy: false,
        canDuplicate: true,
      },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.findAll('[aria-level]').length).toBeGreaterThan(0))
    await wrapper.get('button[aria-label="Duplicate Kontakt"]').trigger('click')
    expect(wrapper.emitted('duplicate')).toEqual([['contact']])
    wrapper.unmount()
  })

  it('takes duplicate and delete into a row menu on a phone and keeps the edit button', async () => {
    stubMatchMedia(true)
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withTree }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => tree }))
    await useSchema().load()
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'de',
        localeQuery: '',
        label: 'Seiten',
        liveLabel: 'Published',
        busy: false,
        canDuplicate: true,
      },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.findAll('[aria-level]').length).toBeGreaterThan(0))
    expect(wrapper.find(`button[aria-label="${en['list.rowMore'].replace('{name}', 'Kontakt')}"]`).exists()).toBe(true)
    expect(wrapper.find('button[aria-label="Duplicate Kontakt"]').exists()).toBe(false)
    expect(wrapper.find(`[aria-label="${en['list.rowEdit'].replace('{name}', 'Kontakt')}"]`).exists()).toBe(true)
    wrapper.unmount()
  })

  it('names a page with the status the list reads for it, not with a word of its own', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withListAll }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => tree }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: () => ({
          items: [
            { id: 'about', status: 'published' },
            { id: 'team', status: 'finished' },
            { id: 'contact', status: 'draft' },
          ],
          total: 3,
        }),
      }),
    )
    await useSchema().load()
    const statusChoices = [
      { value: 'draft', label: 'Draft' },
      { value: 'finished', label: 'Finished' },
      { value: 'published', label: 'Published' },
    ]
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'de',
        localeQuery: '',
        label: 'Seiten',
        liveLabel: 'Published',
        busy: false,
        workflow: { field: 'status', live: 'published', draft: 'draft' },
        statusChoices,
      },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.find('.collection-tree__status').text()).not.toBe(''))
    await vi.waitFor(() =>
      expect(wrapper.findAll('.collection-tree__status').map((cell) => cell.text())).toContain('Draft'),
    )
    expect(wrapper.findAll('.collection-tree__status').map((cell) => cell.text())).not.toContain(en['tree.notLive'])
    wrapper.unmount()
  })

  it('puts a status in words that no choice names', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withListAll }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => tree }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: () => ({
          items: [
            { id: 'about', status: 'published' },
            { id: 'contact', status: 'signed_off' },
          ],
          total: 2,
        }),
      }),
    )
    await useSchema().load()
    const statusChoices = [
      { value: 'draft', label: 'Draft' },
      { value: 'published', label: 'Published' },
    ]
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'de',
        localeQuery: '',
        label: 'Seiten',
        liveLabel: 'Published',
        busy: false,
        workflow: { field: 'status', live: 'published', draft: 'draft' },
        statusChoices,
      },
      attachTo: document.body,
    })
    await vi.waitFor(() =>
      expect(wrapper.findAll('.collection-tree__status').map((cell) => cell.text())).toContain('Signed off'),
    )
    wrapper.unmount()
  })

  const workflowProps = {
    workflow: { field: 'status', live: 'published', draft: 'draft' },
    statusChoices: [
      { value: 'draft', label: 'Draft' },
      { value: 'published', label: 'Published' },
    ],
  }
  const statusTexts = (wrapper: Awaited<ReturnType<typeof mounted>>) =>
    wrapper.findAll('td.collection-tree__status').map((cell) => cell.text())

  it('reads titles and statuses of another locale in one scan', async () => {
    let asked = 0
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withListAll }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => tree }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: () => {
          asked++
          return {
            items: [
              { id: 'about', title: 'About us', status: 'published' },
              { id: 'contact', title: 'Contact', status: 'draft' },
            ],
            total: 2,
          }
        },
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'en',
        localeQuery: '',
        label: 'Seiten',
        liveLabel: 'Published',
        busy: false,
        ...workflowProps,
      },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(labels(wrapper)).toEqual(['About us', 'Contact']))
    expect(statusTexts(wrapper)).toEqual(['Published', 'Draft'])
    expect(asked).toBe(1)
    wrapper.unmount()
  })

  it('heads the status column with the live word when no workflow status is read', async () => {
    const wrapper = await mounted()
    expect(wrapper.get('th.collection-tree__status').text()).toBe(en['tree.col.live'])
    wrapper.unmount()
  })

  it('heads the status column with the workflow word once the workflow statuses are read', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withListAll }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => tree }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: () => ({
          items: [
            { id: 'about', status: 'published' },
            { id: 'contact', status: 'draft' },
          ],
          total: 2,
        }),
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'de',
        localeQuery: '',
        label: 'Seiten',
        liveLabel: 'Published',
        busy: false,
        ...workflowProps,
      },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.get('th.collection-tree__status').text()).toBe(en['list.col.workflow']))
    wrapper.unmount()
  })

  it('shows a dash instead of the live word for a page the status read does not list', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withListAll }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => tree }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: () => ({ items: [{ id: 'about', status: 'published' }], total: 1 }),
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'de',
        localeQuery: '',
        label: 'Seiten',
        liveLabel: 'Published',
        busy: false,
        ...workflowProps,
      },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(statusTexts(wrapper)).toContain('Published'))
    expect(statusTexts(wrapper)).toEqual(['—' + en['tree.statusUnknown'], 'Published'])
    wrapper.unmount()
  })

  it('says at the status of an untranslated page that the translation is missing, not that the status was not read', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withListAll }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => tree }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: () => ({
          items: [
            { id: 'about', title: 'About us', status: 'published', _translations: { en: true } },
            { id: 'contact', title: null, status: null, _translations: { en: false } },
          ],
          total: 2,
        }),
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'en',
        localeQuery: '',
        label: 'Pages',
        liveLabel: 'Published',
        busy: false,
        ...workflowProps,
      },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(statusTexts(wrapper)).toEqual(['Published', '—' + en['list.noTranslation']]))
    wrapper.unmount()
  })

  it('marks a page with a working copy beside its status, in both places a row shows the status', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withListAll }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => tree }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: () => ({
          items: [
            { id: 'about', status: 'published', _workingCopy: true },
            { id: 'contact', status: 'draft', _workingCopy: true },
            { id: 'team', status: 'draft' },
          ],
          total: 3,
        }),
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'de',
        localeQuery: '',
        label: 'Seiten',
        liveLabel: 'Published',
        busy: false,
        ...workflowProps,
      },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.find('[data-test="working-copy-badge"]').exists()).toBe(true))
    await wrapper.findAll('[aria-level]')[1]!.trigger('keydown', { key: 'ArrowRight' })
    const badgesOf = (label: string) =>
      wrapper
        .findAll('[aria-level]')
        .find((row) => row.find('.collection-tree__label').text() === label)!
        .findAll('[data-test="working-copy-badge"]')
    expect(badgesOf('Über uns').map((badge) => badge.text())).toEqual([
      en['workingCopy.badge'],
      en['workingCopy.badge'],
    ])
    expect(badgesOf('Über uns').map((badge) => badge.attributes('data-variant'))).toEqual(
      badgesOf('Über uns').map(() => 'info'),
    )
    expect(badgesOf('Kontakt')).toHaveLength(2)
    expect(badgesOf('Kontakt').map((badge) => badge.attributes('data-variant'))).toEqual(
      badgesOf('Kontakt').map(() => 'warning'),
    )
    expect(badgesOf('Team')).toHaveLength(0)
    wrapper.unmount()
  })

  it('says under an untitled page without a translation that there is none, also in the primary locale', async () => {
    const id = '3f2b7c1e-9a44-4d1e-8c55-0a1b2c3d4e5f'
    const untitled: PageTreeNode[] = [
      {
        id,
        parent: null,
        missingAbove: null,
        label: id,
        paths: { de: null, en: '/en/empty' },
        live: { de: false, en: true },
      },
      tree[0]!,
    ]
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withTree }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => untitled }))
    await useSchema().load()
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'de',
        localeQuery: '',
        label: 'Seiten',
        liveLabel: 'Published',
        busy: false,
      },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(labels(wrapper)).toContain(en['common.untitled']))
    const said = wrapper
      .findAll('[aria-level]')
      .map((row) => [
        row.get('.collection-tree__label').text(),
        row.find('.title-locale__missing').exists() && row.get('.title-locale__missing').text(),
      ])
    expect(said).toEqual(
      expect.arrayContaining([
        [en['common.untitled'], en['list.noTranslation']],
        ['Über uns', false],
      ]),
    )
    wrapper.unmount()
  })

  it('names a page without a title with the common untitled word and never with its id', async () => {
    const untitled: PageTreeNode[] = [
      {
        id: '3f2b7c1e-9a44-4d1e-8c55-0a1b2c3d4e5f',
        parent: null,
        missingAbove: null,
        label: '3f2b7c1e-9a44-4d1e-8c55-0a1b2c3d4e5f',
        paths: { de: '/leer', en: null },
        live: { de: true, en: false },
      },
      {
        id: 'about',
        parent: null,
        missingAbove: null,
        label: 'Über uns',
        paths: { de: '/ueber-uns', en: null },
        live: { de: true, en: false },
      },
    ]
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withTree }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => untitled }))
    await useSchema().load()
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'de',
        localeQuery: '',
        label: 'Seiten',
        liveLabel: 'Published',
        busy: false,
      },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(labels(wrapper)).toContain(en['common.untitled']))
    expect(wrapper.text()).not.toContain('3f2b7c1e')
    expect(wrapper.findAll('.record-name--untitled').map((item) => item.text())).toEqual([en['common.untitled']])
    wrapper.unmount()
  })

  it("falls back to the tree's own live word when the collection offers no listAll", async () => {
    const wrapper = await mounted()
    await wrapper.setProps(workflowProps)
    expect(statusTexts(wrapper)).toEqual(['Published', 'Published'])
    wrapper.unmount()
  })

  it("falls back to the tree's own live word when the status read fails", async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withListAll }))
    unregisterAll.push(registerEndpoint('/api/admin/pages/tree', { method: 'GET', handler: () => tree }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages', {
        method: 'GET',
        handler: () => {
          throw new Error('unreadable')
        },
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'de',
        localeQuery: '',
        label: 'Seiten',
        liveLabel: 'Published',
        busy: false,
        ...workflowProps,
      },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(labels(wrapper)).toEqual(['Kontakt', 'Über uns']))
    expect(statusTexts(wrapper)).toEqual(['Published', 'Published'])
    wrapper.unmount()
  })

  it('offers no duplicate button on a page that has no version in the shown language', async () => {
    const wrapper = await mounted('en')
    await wrapper.setProps({ canDuplicate: true })
    expect(wrapper.find('button[aria-label="Duplicate Über uns"]').exists()).toBe(true)
    expect(wrapper.find('button[aria-label="Duplicate Kontakt"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows only the row being duplicated as busy and disables the other duplicate buttons', async () => {
    const wrapper = await mounted()
    await wrapper.setProps({ canDuplicate: true, busy: true, duplicatingId: 'contact' })
    const running = wrapper.get('button[aria-label="Duplicate Kontakt"]')
    expect(running.attributes('aria-busy')).toBe('true')
    expect(running.attributes('disabled')).toBeDefined()
    const other = wrapper.get('button[aria-label="Duplicate Über uns"]')
    expect(other.attributes('aria-busy')).toBeUndefined()
    expect(other.attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('shows the row checked before a delete as busy without taking its button from the keyboard', async () => {
    const wrapper = await mounted()
    await wrapper.setProps({ busy: true, checkingId: 'contact' })
    const running = wrapper.get('button[aria-label="Delete Kontakt"]')
    expect(running.attributes('aria-busy')).toBe('true')
    expect(running.attributes('aria-disabled')).toBe('true')
    expect(running.attributes('disabled')).toBeUndefined()
    expect(wrapper.get('button[aria-label="Delete Über uns"]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('keeps a branch open for the session', async () => {
    const first = await mounted()
    await first.findAll('[aria-level]')[1]!.trigger('keydown', { key: 'ArrowRight' })
    first.unmount()
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
    const second = await mounted()
    expect(labels(second)).toEqual(['Kontakt', 'Über uns', 'Team'])
    second.unmount()
  })

  describe('search', () => {
    const stored = () => sessionStorage.getItem('kestrel.admin.tree.pages')
    const row = (wrapper: Awaited<ReturnType<typeof mounted>>, label: string) =>
      wrapper.findAll('[aria-level]').find((item) => item.find('.collection-tree__label').text() === label)!

    it('shows the matching pages with their ancestors opened and counts only the shown siblings', async () => {
      const wrapper = await mounted()
      await wrapper.setProps({ search: '  TEAM ' })
      expect(labels(wrapper)).toEqual(['Über uns', 'Team'])
      expect(row(wrapper, 'Über uns').attributes('aria-expanded')).toBe('true')
      expect(row(wrapper, 'Über uns').attributes('aria-setsize')).toBe('1')
      expect(row(wrapper, 'Team').attributes('aria-level')).toBe('2')
      expect(row(wrapper, 'Team').attributes('aria-setsize')).toBe('1')
      expect(wrapper.get('.collection-tree__count').text()).toBe(en['tree.searchResult'].replace('{total}', '1'))
      await vi.waitFor(() =>
        expect(wrapper.get('[role="status"]').text()).toBe(en['tree.searchResult'].replace('{total}', '1')),
      )
      expect(row(wrapper, 'Über uns').classes()).toContain('collection-tree__row--context')
      expect(row(wrapper, 'Team').classes()).not.toContain('collection-tree__row--context')
      expect(stored()).toBeNull()
      wrapper.unmount()
    })

    it("matches the last segment of the page's path in the list locale", async () => {
      const wrapper = await mounted()
      await wrapper.setProps({ search: 'ueber' })
      expect(labels(wrapper)).toEqual(['Über uns'])
      expect(row(wrapper, 'Über uns').attributes('aria-expanded')).toBeUndefined()
      wrapper.unmount()
    })

    it('opens and closes branches while searching without changing the remembered branches, and restores them when the search is cleared', async () => {
      const wrapper = await mounted()
      await row(wrapper, 'Über uns').trigger('keydown', { key: 'ArrowRight' })
      expect(labels(wrapper)).toEqual(['Kontakt', 'Über uns', 'Team'])
      const before = stored()
      expect(before).toBe('["about"]')

      await wrapper.setProps({ search: 'team' })
      await row(wrapper, 'Über uns').trigger('keydown', { key: 'ArrowLeft' })
      expect(labels(wrapper)).toEqual(['Über uns'])
      expect(row(wrapper, 'Über uns').attributes('aria-expanded')).toBe('false')
      expect(stored()).toBe(before)

      await wrapper.setProps({ search: '' })
      expect(labels(wrapper)).toEqual(['Kontakt', 'Über uns', 'Team'])
      expect(stored()).toBe(before)
      wrapper.unmount()
    })

    it('keeps a collapsed tree collapsed after a search is cleared', async () => {
      const wrapper = await mounted()
      await wrapper.setProps({ search: 'team' })
      expect(labels(wrapper)).toEqual(['Über uns', 'Team'])
      await wrapper.setProps({ search: '' })
      expect(labels(wrapper)).toEqual(['Kontakt', 'Über uns'])
      expect(stored()).toBeNull()
      wrapper.unmount()
    })

    it('shows its own empty state when no page matches', async () => {
      const wrapper = await mounted()
      await wrapper.setProps({ search: 'Sommerfest' })
      expect(wrapper.findAll('[aria-level]')).toHaveLength(0)
      expect(wrapper.text()).toContain(en['tree.noSearchMatch.desc'].replace('{query}', 'Sommerfest'))
      expect(wrapper.text()).not.toContain(en['list.empty.title'])
      expect(wrapper.find('.collection-tree__count').exists()).toBe(false)
      await vi.waitFor(() =>
        expect(wrapper.get('[role="status"]').text()).toBe(en['tree.searchResults'].replace('{total}', '0')),
      )
      wrapper.unmount()
    })
  })

  it('offers to try again when the pages could not be loaded, shows them once it can and puts the focus on the first', async () => {
    let failing = true
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withTree }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/tree', {
        method: 'GET',
        handler: (event) => {
          if (!failing) return tree
          event.node.res.statusCode = 500
          return { error: 'down', code: 'INTERNAL', retryable: false }
        },
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'de',
        localeQuery: '',
        label: 'Seiten',
        liveLabel: 'Published',
        busy: false,
      },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error .ui-alert__actions button').exists()).toBe(true))
    const retry = wrapper.get<HTMLButtonElement>('.ui-alert--error .ui-alert__actions button')
    expect(retry.text()).toBe(en['common.retry'])

    failing = false
    retry.element.focus()
    await retry.trigger('click')

    await vi.waitFor(() => expect(document.activeElement?.getAttribute('aria-level')).toBe('1'))
    expect(wrapper.find('.ui-alert--error').exists()).toBe(false)
    wrapper.unmount()
  })

  it.each([
    ['keeps the focus on the retry button through a second failure', false],
    ['puts the focus on the empty text after a retry that finds no pages', true],
  ])('%s', async (_name, recovers) => {
    let asked = 0
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: withTree }))
    unregisterAll.push(
      registerEndpoint('/api/admin/pages/tree', {
        method: 'GET',
        handler: (event) => {
          asked += 1
          if (recovers && asked > 1) return []
          event.node.res.statusCode = 500
          return { error: 'down', code: 'INTERNAL', retryable: false }
        },
      }),
    )
    await useSchema().load()
    const wrapper = await mountSuspended(CollectionTree, {
      props: {
        collection: 'pages',
        locale: 'de',
        localeQuery: '',
        label: 'Seiten',
        liveLabel: 'Published',
        busy: false,
      },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error .ui-alert__actions button').exists()).toBe(true))
    const retry = wrapper.get<HTMLButtonElement>('.ui-alert--error .ui-alert__actions button')

    retry.element.focus()
    await retry.trigger('click')

    await vi.waitFor(() => expect(asked).toBe(2))
    if (recovers)
      await vi.waitFor(() => expect(document.activeElement?.classList.contains('ui-empty__title')).toBe(true))
    else {
      await vi.waitFor(() => expect(retry.attributes('aria-disabled')).toBeUndefined())
      expect(document.activeElement).toBe(retry.element)
    }
    wrapper.unmount()
  })
})
