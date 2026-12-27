import { computed } from 'vue'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import CollectionListTable from './CollectionListTable.vue'
import { keyboardFocus } from '../utils/__fixtures__/keyboard-focus'

const schema: AdminSchema = {
  locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
  collections: [],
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

const props = {
  columns: [{ key: 'title' as const, labelKey: 'list.col.title', sortable: true }],
  collection: 'pages',
  localeQuery: '?locale=en',
  locale: 'en',
  primaryLocale: 'de',
  sort: '',
  busy: false,
  selected: new Set<string>(),
  allSelected: false,
  headerIndeterminate: false,
  statusChoices: [],
}

function stubMatchMedia() {
  const base: MediaQueryList = {
    matches: false,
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

describe('CollectionListTable', () => {
  beforeEach(stubMatchMedia)

  it('marks the selected rows for their styling', async () => {
    const rows = [
      { id: 'a', title: 'Hello', _translations: { en: true } },
      { id: 'b', title: 'World', _translations: { en: true } },
    ]
    const wrapper = await mountSuspended(CollectionListTable, { props: { ...props, rows, selected: new Set(['b']) } })
    expect(wrapper.findAll('tbody tr').map((row) => row.classes('is-selected'))).toEqual([false, true])
    wrapper.unmount()
  })

  it('says in words that a row has no translation when no fallback title can be offered', async () => {
    const rows = [
      { id: 'a', title: null, _translations: { en: false } },
      { id: 'b', title: 'Hello', _translations: { en: true } },
    ]
    const wrapper = await mountSuspended(CollectionListTable, { props: { ...props, rows } })
    const cells = wrapper.findAll('td.list-table__col--title')
    expect(cells[0]!.find('.title-locale__missing').text()).toBe(en['list.noTranslation'])
    expect(cells[1]!.find('.title-locale__missing').exists()).toBe(false)
    wrapper.unmount()
  })

  it('locks the deletion of every entry with its reason where the account may not delete any', async () => {
    onTestFinished(() => {
      schema.collections = []
    })
    schema.collections = [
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
        capabilities: { delete: { method: 'DELETE', path: '/pages/:id' } },
      },
    ]
    const deleteBlocked = 'This account does not see when this was last saved.'
    const rows = [{ id: 'a', title: 'Hello', _translations: { en: true } }]
    const wrapper = await mountSuspended(CollectionListTable, {
      props: { ...props, rows, deleteBlocked },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const button = wrapper.get(`[aria-label="${en['list.rowDelete'].replace('{name}', 'Hello')}"]`)
    expect(button.classes()).toContain('ui-button--icon-danger')
    expect(button.attributes('disabled')).toBeDefined()
    await keyboardFocus(wrapper.get('.ui-disabled-hint[tabindex="0"]'))
    await vi.waitFor(() => expect(document.querySelector('.ui-tooltip')?.textContent).toContain(deleteBlocked))
  })

  it('offers the fallback badge instead of the sentence when the primary title exists', async () => {
    const rows = [{ id: 'a', title: null, _translations: { en: false } }]
    const wrapper = await mountSuspended(CollectionListTable, {
      props: { ...props, rows, fallbackTitles: { a: 'Startseite' } },
    })
    const cell = wrapper.get('td.list-table__col--title')
    expect(cell.find('.title-locale').text()).toBe('DE')
    expect(cell.find('.title-locale__missing').exists()).toBe(false)
    wrapper.unmount()
  })

  it.each([
    ['a missing translation', { title: null, _translations: { en: false } }, en['list.missingTranslation']],
    ['an emptied title', { title: '', _translations: { en: true } }, en['list.emptyTitle']],
  ])('says at the language of a borrowed title that the cause is %s', async (_cause, row, text) => {
    const wrapper = await mountSuspended(CollectionListTable, {
      props: { ...props, rows: [{ id: 'a', ...row }], fallbackTitles: { a: 'Startseite' } },
      attachTo: document.body,
    })
    await keyboardFocus(wrapper.get('.title-locale'))
    await vi.waitFor(() => expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain(text))
    wrapper.unmount()
  })

  it('still says that a translation is out of date when its title is empty', async () => {
    const rows = [{ id: 'a', title: '', _translations: { en: true } }]
    const wrapper = await mountSuspended(CollectionListTable, {
      props: { ...props, rows, fallbackTitles: { a: 'Startseite' }, staleIds: new Set(['a']) },
    })
    const cell = wrapper.get('td.list-table__col--title')
    expect(cell.get('.title-locale').text()).toBe('DE')
    expect(cell.get('.list-table__stale').text()).toBe(en['list.translationStale'])
    wrapper.unmount()
  })

  it('claims neither a path nor a status in a language the entry is not translated into', async () => {
    const columns = [
      ...props.columns,
      { key: 'path' as const, labelKey: 'list.col.path', sortable: false },
      { key: 'status' as const, labelKey: 'list.col.status', sortable: false },
    ]
    const workflow = { field: 'status', live: 'published', draft: 'draft' }
    const statusChoices = [
      { value: 'draft', label: 'Draft' },
      { value: 'published', label: 'Published' },
    ]
    const rows = [
      { id: 'a', title: null, status: null, _paths: { de: '/hafen', en: null }, _translations: { en: false } },
      { id: 'b', title: 'Hello', status: null, _paths: { de: '/hallo', en: '/en/hello' }, _translations: { en: true } },
    ]
    const wrapper = await mountSuspended(CollectionListTable, {
      props: { ...props, columns, workflow, statusChoices, rows, fallbackTitles: { a: 'Hafen' } },
    })
    const texts = (selector: string) => wrapper.findAll(selector).map((cell) => cell.text())
    expect(texts('td.list-table__col--path')).toEqual([en['tree.noPath'], '/en/hello'])
    expect(texts('td.list-table__col--status')).toEqual(['—' + en['list.noTranslation'], 'Draft'])
    expect(texts('.list-table__sub-path')).toEqual([en['tree.noPath'], '/en/hello'])
    expect(texts('.list-table__status--card')).toEqual(['—' + en['list.noTranslation'], 'Draft'])
    wrapper.unmount()
  })

  it.each([
    ['page', { type: 'products', id: 'gone' }, 'products'],
    ['mount', { type: 'pages', id: 'gone' }, 'products'],
  ] as const)(
    'marks an entry whose %s above is deleted and says why and what to do',
    async (cause, above, collection) => {
      const rows = [
        { id: 'a', title: 'Hello', _missingAbove: above },
        { id: 'b', title: 'World', _missingAbove: null },
      ]
      const wrapper = await mountSuspended(CollectionListTable, {
        props: { ...props, collection, rows },
        attachTo: document.body,
      })
      const cells = wrapper.findAll('td.list-table__col--title')
      expect(cells[0]!.get('.orphan-mark').text()).toBe(en['list.orphan'])
      expect(cells[1]!.find('.orphan-mark').exists()).toBe(false)
      await keyboardFocus(cells[0]!.get('.orphan-mark'))
      await vi.waitFor(() =>
        expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain(en[`list.orphan.${cause}`]),
      )
      expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain(en[`list.orphan.${cause}.fix`])
      wrapper.unmount()
    },
  )

  it('marks a translation that is older than its source with a badge beside the title', async () => {
    const rows = [
      { id: 'a', title: 'Hello', _translations: { en: true } },
      { id: 'b', title: 'World', _translations: { en: true } },
    ]
    const wrapper = await mountSuspended(CollectionListTable, { props: { ...props, rows, staleIds: new Set(['a']) } })
    const cells = wrapper.findAll('td.list-table__col--title')
    expect(cells[0]!.get('.list-table__stale').text()).toBe(en['list.translationStale'])
    expect(cells[1]!.find('.list-table__stale').exists()).toBe(false)
    wrapper.unmount()
  })
  it('marks an entry that has a working copy with a badge in its status cell, also on an offline entry, without calling the copy old', async () => {
    const rows = [
      { id: 'a', title: 'Hello', status: 'published', _translations: { en: true }, _workingCopy: true },
      { id: 'b', title: 'World', status: 'published', _translations: { en: true } },
      { id: 'c', title: 'Gone', status: 'draft', _translations: { en: true }, _workingCopy: true },
    ]
    const workflow = { field: 'status', live: 'published', draft: 'draft' }
    const wrapper = await mountSuspended(CollectionListTable, {
      props: {
        ...props,
        columns: [...props.columns, { key: 'status' as const, labelKey: 'list.col.status', sortable: false }],
        workflow,
        rows,
      },
    })
    const badges = wrapper.findAll('tbody tr').map((row) => row.find('[data-test="working-copy-badge"]'))
    expect(badges[0]!.text()).toBe(en['workingCopy.badge'])
    expect(badges[1]!.exists()).toBe(false)
    expect(badges[2]!.text()).toBe(en['workingCopy.badge'])
    wrapper.unmount()
  })

  it('lists a title written as rich text as its words', async () => {
    const rows = [{ id: 'a', title: '<h1>Our <strong>story</strong></h1>', _translations: { en: true } }]
    const wrapper = await mountSuspended(CollectionListTable, { props: { ...props, rows } })
    expect(wrapper.get('td.list-table__col--title').text()).toContain('Our story')
    expect(wrapper.html()).not.toContain('&lt;h1')
    wrapper.unmount()
  })

  it('names the rows of a collection without a title by its name field and links the name to the editor', async () => {
    schema.collections = [
      {
        name: 'people',
        mode: 'multi',
        translatable: true,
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
        fields: {},
        capabilities: { readAny: { method: 'GET', path: '/admin/people/:id' } },
      },
    ]
    onTestFinished(() => {
      schema.collections = []
    })
    const rows = [
      { id: 'a', fullName: 'Ada', _translations: { en: true } },
      { id: 'b', fullName: null, _translations: { en: false } },
      { id: 'c', fullName: '', _translations: { en: true } },
    ]
    const wrapper = await mountSuspended(CollectionListTable, {
      props: {
        ...props,
        collection: 'people',
        columns: [
          { key: 'title' as const, field: 'fullName', labelKey: 'list.col.title', label: 'Full name', sortable: true },
        ],
        rows,
        fallbackTitles: { b: 'Berta' },
      },
    })
    const names = wrapper.findAll('td.list-table__col--title .record-name')
    expect(names.map((name) => name.text())).toEqual(['Ada', 'Berta', en['common.untitled']])
    expect(names.map((name) => name.classes('record-name--untitled'))).toEqual([false, false, true])
    expect(names.map((name) => name.attributes('href'))).toEqual(
      ['a', 'b', 'c'].map((id) => `/admin/people/${id}?locale=en`),
    )
    expect(wrapper.get('th.list-table__col--title').text()).toBe('Full name')
    await wrapper.get('th.list-table__col--title button').trigger('click')
    expect(wrapper.emitted('sort')).toEqual([['fullName']])
    wrapper.unmount()
  })
})
