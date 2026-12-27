import type { VueWrapper } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { computed, nextTick } from 'vue'
import { describe, expect, it, onTestFinished } from 'vitest'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import type { VariantWatchEntry } from '../composables/useVariantWatch'
import type { LibraryItem } from '../utils/library'
import MediaTable from './MediaTable.vue'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: { downloadMedia: { method: 'GET', path: '/media/:id/file' } },
}

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

function file(over: Partial<MediaItem> = {}): MediaItem {
  return {
    id: 'f1',
    filename: 'a.jpg',
    folder: '',
    contentType: 'image/jpeg',
    size: 1,
    path: '/media/f1/a.jpg',
    available: true,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'human' },
    textOrigin: { alt: null, description: null, title: null },
    width: null,
    height: null,
    alt: null,
    title: null,
    description: null,
    variants: [],
    variantCounts: { done: 0, pending: 1, error: 0, failed: 0 },
    focus: null,
    framing: { focus: null, crops: {}, width: null, height: null, ratios: [] },
    ...over,
  }
}

async function clickCount(el: { element: Element }, detail: number): Promise<void> {
  el.element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }))
  await nextTick()
}

function libraryItem(f: MediaItem): LibraryItem {
  return { type: 'file', file: f }
}

describe('MediaTable pick-mode gating', () => {
  it('ignores a click on an unavailable file and shows the processing label', async () => {
    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [libraryItem(file({ available: false }))], isSelected: () => false, pick: true },
    })

    await wrapper.get('[data-test="row-file-f1"]').trigger('click')
    expect(wrapper.emitted('select')).toBeUndefined()
    expect(wrapper.get('[data-test="row-file-f1"]').attributes('aria-disabled')).toBe('true')
    expect(wrapper.get('.media-table__processing').text()).toBe('Processing…')
  })

  it('ignores a double click and the Enter key on an unavailable file', async () => {
    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [libraryItem(file({ available: false }))], isSelected: () => false, pick: true },
    })

    await wrapper.get('[data-test="row-file-f1"]').trigger('dblclick')
    await wrapper.get('[data-test="row-file-f1"]').trigger('keydown.enter')
    expect(wrapper.emitted('open')).toBeUndefined()
  })

  it('selects an unavailable file normally outside pick mode', async () => {
    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [libraryItem(file({ available: false }))], isSelected: () => false },
    })

    await wrapper.get('[data-test="row-file-f1"]').trigger('click')
    expect(wrapper.emitted('select')).toBeDefined()
    expect(wrapper.get('[data-test="row-file-f1"]').attributes('aria-disabled')).toBeUndefined()
  })

  it('unblocks a file once the poll reports it available, even though the listing is still stale', async () => {
    const override = new Map<string, VariantWatchEntry>([
      ['f1', { variants: [], variantCounts: { done: 3, pending: 0, error: 0, failed: 0 }, available: true }],
    ])
    const wrapper = await mountSuspended(MediaTable, {
      props: {
        items: [libraryItem(file({ available: false }))],
        isSelected: () => false,
        pick: true,
        variantOverride: override,
      },
    })

    await wrapper.get('[data-test="row-file-f1"]').trigger('click')
    expect(wrapper.emitted('select')).toBeDefined()
    expect(wrapper.get('[data-test="row-file-f1"]').attributes('aria-disabled')).toBeUndefined()
  })

  it('never gates a file the field already holds, even while it is unavailable', async () => {
    const wrapper = await mountSuspended(MediaTable, {
      props: {
        items: [libraryItem(file({ available: false }))],
        isSelected: () => false,
        pick: true,
        storedIds: new Set(['f1']),
      },
    })

    await wrapper.get('[data-test="row-file-f1"]').trigger('click')
    expect(wrapper.emitted('select')).toBeDefined()
    expect(wrapper.get('[data-test="row-file-f1"]').attributes('aria-disabled')).toBeUndefined()
    expect(wrapper.find('.media-table__processing').exists()).toBe(false)
  })

  it('lets a selected unavailable file be deselected, still labelled as processing', async () => {
    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [libraryItem(file({ available: false }))], isSelected: () => true, pick: true },
    })

    await wrapper.get('[data-test="row-file-f1"]').trigger('click')
    expect(wrapper.emitted('select')).toBeDefined()
    expect(wrapper.get('[data-test="row-file-f1"]').attributes('aria-disabled')).toBeUndefined()
    expect(wrapper.find('.media-table__processing').exists()).toBe(true)
  })
})

describe('MediaTable row actions', () => {
  it('keeps the keys pressed on a row\'s "…" button away from the row and the listing', async () => {
    const wrapper = await mountSuspended(MediaTable, {
      props: {
        items: [libraryItem(file())],
        isSelected: () => false,
        pick: true,
        tileMenu: [{ label: 'Delete', value: 'delete', danger: true }],
      },
      attachTo: document.body,
    })
    const heard: string[] = []
    const listen = (e: KeyboardEvent) => {
      heard.push(e.key)
    }
    document.addEventListener('keydown', listen)
    try {
      const trigger = wrapper.get('[data-test="row-file-f1"] .ui-table__col--actions button')
      for (const key of [' ', 'Enter', 'ArrowDown', 'Home', 'Tab', 'Escape']) {
        trigger.element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
      }
      expect(wrapper.emitted('open')).toBeUndefined()
      expect(wrapper.emitted('select')).toBeUndefined()
      expect(heard).toEqual(['Tab', 'Escape'])
    } finally {
      document.removeEventListener('keydown', listen)
      wrapper.unmount()
    }
  })
})

describe('MediaTable origin label', () => {
  const originCases = [
    ['ai', 'AI-generated'],
    ['mixed', 'Partly AI-generated'],
    ['unknown', 'Origin unknown'],
  ] as const

  it.each(originCases)('shows the %s origin on the row outside pick mode', async (origin, label) => {
    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [libraryItem(file({ provenance: { origin } }))], isSelected: () => false },
    })

    expect(wrapper.get('.media-table__ai').text()).toBe(label)
    expect(wrapper.get('.media-table__ai').classes()).toContain('ui-badge')
    expect(wrapper.get('.media-table__ai').attributes('data-variant')).toBe('muted')
  })

  it('shows no label for a human-made file', async () => {
    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [libraryItem(file({ provenance: { origin: 'human' } }))], isSelected: () => false },
    })

    expect(wrapper.find('.media-table__ai').exists()).toBe(false)
  })

  it.each(originCases)('shows no %s label in pick mode', async (origin) => {
    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [libraryItem(file({ provenance: { origin } }))], isSelected: () => false, pick: true },
    })

    expect(wrapper.find('.media-table__ai').exists()).toBe(false)
  })
})

describe('MediaTable marks of a file', () => {
  it('stands the marks together in one row below the name', async () => {
    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [libraryItem(file({ alt: null, provenance: { origin: 'ai' } }))], isSelected: () => false },
    })

    const marks = wrapper.get('.media-table__marks')
    expect(marks.find('.media-alt-missing').exists()).toBe(true)
    expect(marks.find('.media-table__ai').exists()).toBe(true)
  })

  it('gives a folder name the tooltip of clipped text', async () => {
    const wrapper = await mountSuspended(MediaTable, {
      props: {
        items: [{ type: 'folder', folder: { path: 'brand', name: 'brand', count: 1 } }],
        isSelected: () => false,
      },
    })

    expect(wrapper.get('[data-test="row-folder-brand"] .ui-clipped--wrap').text()).toBe('brand')
  })
})

describe('MediaTable double click', () => {
  it('selects on the first click of a double click and ignores the second, so the dblclick opens a selected file', async () => {
    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [libraryItem(file({ available: true }))], isSelected: () => false },
    })
    const row = wrapper.get('[data-test="row-file-f1"]')

    await clickCount(row, 1)
    await clickCount(row, 2)
    await row.trigger('dblclick')

    expect(wrapper.emitted('select')).toHaveLength(1)
    expect(wrapper.emitted('open')).toHaveLength(1)
  })

  it('still reports every click while picking', async () => {
    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [libraryItem(file({ available: true }))], isSelected: () => false, pick: true },
    })
    const row = wrapper.get('[data-test="row-file-f1"]')

    await clickCount(row, 1)
    await clickCount(row, 2)

    expect(wrapper.emitted('select')).toHaveLength(2)
  })
})

describe('MediaTable dimensions', () => {
  it('shows the oriented dimensions of a rotated photo', async () => {
    const rotated = file({
      width: 1200,
      height: 1600,
      framing: { focus: null, crops: {}, width: 1600, height: 1200, ratios: [] },
    })
    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [libraryItem(rotated)], isSelected: () => false },
    })

    expect(wrapper.get('[data-test="row-file-f1"]').text()).toContain('1600\u00a0×\u00a01200')
    expect(wrapper.get('[data-test="row-file-f1"]').text()).not.toContain('1200\u00a0×\u00a01600')
  })
})

describe('MediaTable folder column', () => {
  const nested = file({ id: 'nested-file', filename: 'logo.png', folder: 'brand/2026' })
  const top = file({ id: 'top-file', filename: 'top.png', folder: '' })

  it('shows the folder of every file, the root as its label, when asked to', async () => {
    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [libraryItem(nested), libraryItem(top)], isSelected: () => false, showFolder: true },
    })

    expect(wrapper.findAll('thead th').map((th) => th.text())).toContain('Folder')
    expect(wrapper.get('[data-test="row-file-nested-file"] .media-table__folder').text()).toBe('brand › 2026')
    expect(wrapper.get('[data-test="row-file-top-file"] .media-table__folder').text()).toBe('All media')
    expect(wrapper.find('[title]').exists()).toBe(false)
    expect(wrapper.get('[data-test="row-file-nested-file"] .media-table__folder-line').text()).toBe('brand › 2026')
  })

  it('keeps the columns of a folder row and the parent row aligned with the header', async () => {
    const folderItem: LibraryItem = { type: 'folder', folder: { path: 'brand', name: 'brand', count: 1 } }
    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [folderItem, libraryItem(top)], isSelected: () => false, showFolder: true, parentPath: '' },
    })
    const headers = wrapper.findAll('thead th').length

    for (const row of wrapper.findAll('tbody tr')) expect(row.findAll('td')).toHaveLength(headers)
  })

  it('speaks no missing value in the columns that do not apply to a folder', async () => {
    const folderItem: LibraryItem = { type: 'folder', folder: { path: 'brand', name: 'brand', count: 1 } }
    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [folderItem], isSelected: () => false, showFolder: true, parentPath: '' },
    })
    const dashes = wrapper.findAll('tbody .ui-empty-text')

    expect(dashes.length).toBeGreaterThan(0)
    expect(dashes.filter((dash) => dash.attributes('aria-hidden') !== 'true')).toHaveLength(0)
  })

  it('has no folder column otherwise', async () => {
    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [libraryItem(nested)], isSelected: () => false },
    })

    expect(wrapper.findAll('thead th').map((th) => th.text())).not.toContain('Folder')
    expect(wrapper.find('.media-table__folder').exists()).toBe(false)
  })
})

describe('MediaTable type', () => {
  const cell = (wrapper: VueWrapper, id: string) => wrapper.get(`[data-test="row-file-${id}"] .media-table__col-type`)
  const mountOf = (...files: MediaItem[]) =>
    mountSuspended(MediaTable, { props: { items: files.map(libraryItem), isSelected: () => false } })

  it('shows the extension, and no media type in the text or the title', async () => {
    const docx = file({
      id: 'office',
      filename: 'bericht.docx',
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    })
    const wrapper = await mountOf(docx)

    expect(cell(wrapper, 'office').text()).toBe('DOCX')
    expect(wrapper.html()).not.toContain('openxmlformats')
    expect(wrapper.find('[title]').exists()).toBe(false)
  })

  it('names the type of a name without an extension, or says File', async () => {
    const wrapper = await mountOf(
      file({
        id: 'office',
        filename: 'bericht',
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      }),
      file({ id: 'svg', filename: 'logo', contentType: 'image/svg+xml' }),
      file({ id: 'bytes', filename: 'daten', contentType: 'application/octet-stream' }),
    )

    expect(cell(wrapper, 'office').text()).toBe('DOCX')
    expect(cell(wrapper, 'svg').text()).toBe('SVG')
    expect(cell(wrapper, 'bytes').text()).toBe('File')
    expect(wrapper.text()).not.toContain('octet-stream')
  })
})

describe('MediaTable alternative text warning', () => {
  it('flags an image without an alternative text beside its name, and no other row', async () => {
    const wrapper = await mountSuspended(MediaTable, {
      props: {
        items: [libraryItem(file({ id: 'm', alt: null })), libraryItem(file({ id: 's', alt: 'A tree' }))],
        isSelected: () => false,
      },
    })

    expect(wrapper.get('[data-test="row-file-m"] [data-test="media-alt-missing"]').text()).toBe('Alt text missing')
    expect(wrapper.find('[data-test="row-file-s"] [data-test="media-alt-missing"]').exists()).toBe(false)
  })
})

describe('MediaTable with images still being rendered', () => {
  const polled: VariantWatchEntry = {
    variants: [],
    variantCounts: { done: 7, pending: 6, error: 0, failed: 0 },
    available: true,
  }

  it('shows the progress in the row of a followed file', async () => {
    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [libraryItem(file())], isSelected: () => false, variantOverride: new Map([['f1', polled]]) },
    })
    expect(wrapper.get('[data-test="row-file-f1"] .media-variant-chip').text()).toContain('7/13')
  })

  it('marks a file whose variants are delayed', async () => {
    const wrapper = await mountSuspended(MediaTable, {
      props: {
        items: [libraryItem(file())],
        isSelected: () => false,
        variantOverride: new Map([['f1', polled]]),
        stalledIds: new Set(['f1']),
      },
    })
    expect(wrapper.find('[data-test="row-file-f1"] .media-variant-chip--stalled').exists()).toBe(true)
  })
})

describe('MediaTable note under a variant chip', () => {
  const failed = { variantCounts: { done: 7, pending: 0, error: 0, failed: 6 } }
  const polled: VariantWatchEntry = {
    variants: [],
    variantCounts: { done: 7, pending: 6, error: 0, failed: 0 },
    available: true,
  }
  const note = '[data-test="row-file-f1"] .media-table__variant-note'

  it('shows the next step of failed variants', async () => {
    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [libraryItem(file(failed))], isSelected: () => false },
    })
    expect(wrapper.get(note).text()).toBe('Some variants could not be generated. An administrator can retry them.')
  })

  it('shows the next step of delayed variants', async () => {
    const wrapper = await mountSuspended(MediaTable, {
      props: {
        items: [libraryItem(file())],
        isSelected: () => false,
        variantOverride: new Map([['f1', polled]]),
        stalledIds: new Set(['f1']),
      },
    })
    expect(wrapper.get(note).text()).toBe('Variants are still being generated. Check again later.')
  })

  it('adds no note to the progress', async () => {
    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [libraryItem(file())], isSelected: () => false, variantOverride: new Map([['f1', polled]]) },
    })
    expect(wrapper.find(note).exists()).toBe(false)
  })
})

describe('MediaTable for an account that does not see every field', () => {
  it('has no upload date and no origin for files that carry neither', async () => {
    const { createdAt: _createdAt, provenance: _provenance, ...seen } = file()
    schema.mediaFields = Object.keys(seen)
    onTestFinished(() => {
      delete schema.mediaFields
    })
    const folder: LibraryItem = { type: 'folder', folder: { path: 'a', name: 'a', count: 1 } }
    const partial: LibraryItem = { type: 'file', file: boundaryCast<MediaItem>(seen, 'json') }

    const wrapper = await mountSuspended(MediaTable, {
      props: { items: [folder, partial], parentPath: '', upLabel: 'Up', isSelected: () => false },
    })
    const cells = wrapper.findAll('tr').map((row) => row.findAll('th, td').length)

    expect(new Set(cells).size).toBe(1)
    expect(wrapper.find('.media-table__col-uploaded').exists()).toBe(false)
    expect(wrapper.find('.media-table__uploaded-line').exists()).toBe(false)
    expect(wrapper.find('.media-table__ai').exists()).toBe(false)
  })
})
