import { mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import CollectionListTable from './CollectionListTable.vue'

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
    const rows = [{ id: 'a', title: 'Hello', _translations: { en: true } }, { id: 'b', title: 'World', _translations: { en: true } }]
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
    expect(cells[0]!.find('.list-table__missing').text()).toBe(en['list.noTranslation'])
    expect(cells[1]!.find('.list-table__missing').exists()).toBe(false)
    wrapper.unmount()
  })

  it('offers the fallback badge instead of the sentence when the primary title exists', async () => {
    const rows = [{ id: 'a', title: null, _translations: { en: false } }]
    const wrapper = await mountSuspended(CollectionListTable, { props: { ...props, rows, fallbackTitles: { a: 'Startseite' } } })
    const cell = wrapper.get('td.list-table__col--title')
    expect(cell.find('.list__badge').text()).toBe('DE')
    expect(cell.find('.list-table__missing').exists()).toBe(false)
    wrapper.unmount()
  })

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
    const wrapper = await mountSuspended(CollectionListTable, { props: { ...props, columns: [...props.columns, { key: 'status' as const, labelKey: 'list.col.status', sortable: false }], workflow, rows } })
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
})
