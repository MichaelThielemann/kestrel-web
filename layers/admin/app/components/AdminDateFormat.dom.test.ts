import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import type { MediaItem, MediaTrashItem, RevisionSummary } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { ADMIN_DATE, ADMIN_DATE_TIME } from '../utils/date-format'
import { en } from '../i18n/en'
import MediaTable from './MediaTable.vue'
import MediaTrashTable from './MediaTrashTable.vue'
import PageHistoryDetails from './PageHistoryDetails.vue'

const AT = Date.UTC(2026, 2, 14, 9, 26, 53)
const LATER = Date.UTC(2026, 3, 13, 9, 26, 53)
const dateTime = (ms: number) => new Intl.DateTimeFormat('en', ADMIN_DATE_TIME).format(new Date(ms))
const date = (ms: number) => new Intl.DateTimeFormat('en', ADMIN_DATE).format(new Date(ms))

describe('dates in the admin', () => {
  it('heads a revision in the page history with the shared admin date and time', async () => {
    const summary: RevisionSummary = {
      id: 'r1',
      collection: 'pages',
      documentId: 'd1',
      locale: 'en',
      parentId: null,
      createdAt: AT,
      author: { id: 'u1', name: 'A' },
      kind: 'save',
      label: null,
      status: 'draft',
      live: false,
      bytes: 10,
      skipped: false,
    }
    const wrapper = await mountSuspended(PageHistoryDetails, {
      props: {
        summary,
        detail: null,
        loading: false,
        busy: false,
        isHead: false,
        branch: 1,
        canLabel: false,
        canRestore: false,
        statusChoices: [],
        dirty: false,
        values: {},
        fieldKeys: [],
        fieldLabels: {},
        blocksField: '',
        droppedFields: [],
        missingFields: [],
      },
    })
    expect(wrapper.get('.history-details__title').text()).toBe(dateTime(AT))
  })

  it('shows when a file went to the trash with the shared date and time, and its expiry with the shared date', async () => {
    const item = boundaryCast<MediaTrashItem>(
      {
        id: 'm1',
        filename: 'photo.png',
        contentType: 'image/png',
        size: 2048,
        folder: '',
        trashedAt: AT,
        expiresAt: LATER,
      },
      'json',
    )
    const wrapper = await mountSuspended(MediaTrashTable, {
      props: {
        items: [item],
        selected: new Set<string>(),
        allSelected: false,
        headerIndeterminate: false,
        busy: false,
        canRestore: true,
        canPurge: true,
        now: AT,
        inUse: new Set<string>(),
      },
    })
    const wide = wrapper.findAll('td.media-trash-table__col-wide')
    expect(wide[1]!.text()).toBe(dateTime(AT))
    expect(wrapper.get('.trash-expiry--date').text()).toBe(`(${date(LATER)})`)
    expect(wrapper.find('[title]').exists()).toBe(false)
  })

  it('shows when a file was uploaded with the shared date and time, in its column and in the line for narrow screens', async () => {
    const file = boundaryCast<MediaItem>(
      {
        id: 'f1',
        filename: 'a.jpg',
        folder: '',
        contentType: 'image/jpeg',
        size: 1,
        path: '/media/f1/a.jpg',
        available: true,
        createdAt: AT,
        updatedAt: AT,
        provenance: { origin: 'human' },
        textOrigin: { alt: null, description: null, title: null },
        width: null,
        height: null,
        alt: null,
        title: null,
        description: null,
        variants: [],
        variantCounts: { done: 0, pending: 0, error: 0, failed: 0 },
        focus: null,
        framing: { focus: null, crops: {}, width: null, height: null, ratios: [] },
      },
      'json',
    )
    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [{ type: 'file', file }], isSelected: () => false },
    })
    expect(wrapper.get('td.media-table__col-uploaded').text()).toBe(dateTime(AT))
    expect(wrapper.get('.media-table__uploaded-line').text()).toBe(`${en['media.colUploaded']} ${dateTime(AT)}`)
  })
})
