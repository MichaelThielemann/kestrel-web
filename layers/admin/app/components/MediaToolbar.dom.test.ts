import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { MediaAccept } from '#kestrel-core/app/utils/media-accept'
import { en } from '#kestrel-admin/i18n/en'
import { useSeenFields } from '#kestrel-admin/composables/useSeenFields'
import type { AdminSchema } from '#kestrel-admin/types/api'
import MediaToolbar from './MediaToolbar.vue'
import { keyboardFocus } from '../utils/__fixtures__/keyboard-focus'

const seen = vi.hoisted((): { fields: string[] | undefined } => ({ fields: undefined }))
mockNuxtImport('useSchema', () => () => ({
  schema: computed((): AdminSchema => ({
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: {},
    ...(seen.fields === undefined ? {} : { mediaFields: seen.fields }),
  })),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  refresh: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

async function fileAccept(accept: MediaAccept | undefined) {
  const wrapper = await mountSuspended(MediaToolbar, {
    props: { view: 'grid', search: '', canUpload: true, canCreateFolder: false, accept },
  })
  onTestFinished(() => wrapper.unmount())
  return wrapper.get('input[type="file"]').attributes('accept')
}

describe('MediaToolbar file dialog types', () => {
  it('offers the accepted media types and wildcards, joined with commas', async () => {
    expect(await fileAccept(['image/png', 'video/mp4'])).toBe('image/png,video/mp4')
    expect(await fileAccept(['Video/*'])).toBe('video/*')
  })

  it('offers images for the image shorthand', async () => {
    expect(await fileAccept('image')).toBe('image/*')
  })

  it('offers every file for any, no value and a single string other than the shorthands', async () => {
    expect(await fileAccept('any')).toBeUndefined()
    expect(await fileAccept(undefined)).toBeUndefined()
    expect(await fileAccept(boundaryCast<MediaAccept>('video', 'json'))).toBeUndefined()
  })
})

describe('MediaToolbar actions', () => {
  it('draws the upload and new-folder buttons with their icon through the button, not beside it', async () => {
    const wrapper = await mountSuspended(MediaToolbar, {
      props: { view: 'grid', search: '', canUpload: true, canCreateFolder: true },
    })
    onTestFinished(() => wrapper.unmount())

    const buttons = wrapper.findAll('.ui-button')
    expect(buttons.map((b) => b.get('.ui-button__icon').attributes('data-icon'))).toEqual(['upload', 'folder-plus'])
  })
})

describe('MediaToolbar filter row', () => {
  it('lines up the type segment, the search with its magnifier, the sort and the view switch in one row', async () => {
    const wrapper = await mountSuspended(MediaToolbar, {
      props: { view: 'grid', search: '', canUpload: false, canCreateFolder: false, sort: '-createdAt', resultCount: 3 },
    })
    onTestFinished(() => wrapper.unmount())

    const row = wrapper.get('.media-toolbar__row')
    const order = row
      .findAll(
        '.media-toolbar__filter, .media-toolbar__search, .media-toolbar__sort, .media-toolbar__views > .ui-btngroup',
      )
      .map((el) => el.classes()[0])
    expect(order).toEqual(['media-toolbar__filter', 'media-toolbar__search', 'media-toolbar__sort', 'ui-btngroup'])
    expect(row.find('.media-toolbar__search').find('[data-icon="search"]').exists()).toBe(true)
    expect(wrapper.get('[data-test="media-count"]').text()).toBe('3 files')
    expect(row.find('[data-test="media-count"]').exists()).toBe(true)
  })

  it('draws the view switch with icons only and keeps a name and a tooltip on each of its two buttons', async () => {
    const wrapper = await mountSuspended(MediaToolbar, {
      props: { view: 'grid', search: '', canUpload: false, canCreateFolder: false },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    const items = wrapper.findAll('.media-toolbar__views > .ui-btngroup .ui-btngroup__item')
    expect(items.map((item) => item.get('.ui-btngroup__vh').text())).toEqual(['Grid', 'Table'])
    expect(items.map((item) => item.attributes('aria-pressed'))).toEqual(['true', 'false'])
    await keyboardFocus(items[1]!)
    await vi.waitFor(() => expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain('Table'))
  })
})

function narrowToolbar(width: number) {
  const original = HTMLElement.prototype.getBoundingClientRect
  HTMLElement.prototype.getBoundingClientRect = function rect(this: HTMLElement) {
    return this.classList.contains('media-toolbar') ? new DOMRect(0, 0, width, 30) : original.call(this)
  }
  onTestFinished(() => {
    HTMLElement.prototype.getBoundingClientRect = original
  })
}

describe('MediaToolbar in a narrow column', () => {
  const props = {
    view: 'grid',
    search: '',
    canUpload: false,
    canCreateFolder: false,
    sort: '-createdAt',
    usageFilter: 'all',
    typeFilter: 'all',
  } as const

  it('switches the filter button off with the rest of the row', async () => {
    narrowToolbar(736)
    const wrapper = await mountSuspended(MediaToolbar, { props: { ...props, disabled: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-filters"]').exists()).toBe(true))

    expect(wrapper.get('[data-test="media-filters"]').attributes('disabled')).toBeDefined()
  })

  it('folds type and usage into one filter button and keeps the sort order beside it', async () => {
    narrowToolbar(736)
    const wrapper = await mountSuspended(MediaToolbar, { props: { ...props }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    expect(wrapper.find('.media-toolbar__filter').exists()).toBe(false)
    expect(wrapper.find('[data-test="media-sort"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="media-usage-filter"]').exists()).toBe(false)
    const button = wrapper.get('[data-test="media-filters"]')
    expect(button.text()).toBe('Filter')

    await button.trigger('click')
    await vi.waitFor(() => expect(document.body.querySelector('[data-test="media-usage-filter"]')).not.toBeNull())
    expect(document.body.querySelector('.media-toolbar__filter')).not.toBeNull()
    expect(document.body.querySelector('.ui-popover [data-test="media-sort"]')).toBeNull()
    expect(document.body.querySelector('[data-test="media-filters-clear"]')).toBeNull()
  })

  it('clears the type and the usage filter from the filter menu and closes it', async () => {
    narrowToolbar(736)
    const wrapper = await mountSuspended(MediaToolbar, {
      props: { ...props, typeFilter: 'image', usageFilter: 'unused' },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    await wrapper.get('[data-test="media-filters"]').trigger('click')
    await vi.waitFor(() => expect(document.body.querySelector('[data-test="media-filters-clear"]')).not.toBeNull())
    const clear = document.body.querySelector<HTMLButtonElement>('[data-test="media-filters-clear"]')
    expect(clear?.textContent?.trim()).toBe(en['list.filterClearAll'])
    clear?.click()

    expect(wrapper.emitted('update:typeFilter')).toEqual([['all']])
    expect(wrapper.emitted('update:usageFilter')).toEqual([['all']])
    await vi.waitFor(() => expect(document.body.querySelector('[data-test="media-filters-clear"]')).toBeNull())
  })

  it('shows the sort order of a phone-wide column as a button that names it and opens the orders', async () => {
    narrowToolbar(318)
    const wrapper = await mountSuspended(MediaToolbar, { props: { ...props }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    const button = wrapper.get('[data-test="media-sort"]')
    expect(button.attributes('aria-label')).toBe(`${en['mediaToolbar.sortLabel']}: ${en['mediaToolbar.sortNewest']}`)
    await button.trigger('keydown', { key: 'Enter' })
    await vi.waitFor(() => expect(document.body.querySelectorAll('[role="menuitemradio"]')).toHaveLength(6))
    const largest = [...document.body.querySelectorAll<HTMLElement>('[role="menuitemradio"]')].find((item) =>
      item.textContent?.includes(en['mediaToolbar.sortLargest']),
    )
    largest?.click()

    await vi.waitFor(() => expect(wrapper.emitted('update:sort')).toEqual([['-size']]))
  })

  it('offers no order by a value the account does not see', async () => {
    seen.fields = ['id', 'filename', 'size']
    onTestFinished(() => {
      seen.fields = undefined
    })
    narrowToolbar(318)
    const wrapper = await mountSuspended(MediaToolbar, {
      props: { ...props, sort: 'filename' },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    await wrapper.get('[data-test="media-sort"]').trigger('keydown', { key: 'Enter' })
    await vi.waitFor(() => expect(document.body.querySelectorAll('[role="menuitemradio"]')).toHaveLength(4))
    expect(useSeenFields().mediaOrder()).toBe('filename')
  })

  it('counts the type and usage filters that are set on the button, not the sort order', async () => {
    narrowToolbar(736)
    const wrapper = await mountSuspended(MediaToolbar, {
      props: { ...props, typeFilter: 'image', usageFilter: 'unused', sort: 'size' },
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    expect(wrapper.get('[data-test="media-filters"] .ui-badge').text()).toBe('2')
    await wrapper.setProps({ usageFilter: 'all' })
    expect(wrapper.get('[data-test="media-filters"] .ui-badge').text()).toBe('1')
  })

  it('keeps the filters in the row when the column is wide enough', async () => {
    narrowToolbar(1300)
    const wrapper = await mountSuspended(MediaToolbar, { props: { ...props } })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    expect(wrapper.find('[data-test="media-filters"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="media-sort"]').exists()).toBe(true)
  })
})

describe('MediaToolbar count line at the top level', () => {
  it('names the files on the top level and the total, and falls back to the plain count in a folder or while searching', async () => {
    const mount = async (props: Record<string, unknown>) => {
      const wrapper = await mountSuspended(MediaToolbar, {
        props: { view: 'grid', search: '', canUpload: false, canCreateFolder: false, ...props },
      })
      onTestFinished(() => wrapper.unmount())
      return wrapper.get('[data-test="media-count"]').text()
    }

    expect(await mount({ resultCount: 1, rootTotal: 13 })).toBe('1 file · 13 in total')
    expect(await mount({ resultCount: 4, rootTotal: 13 })).toBe('4 files · 13 in total')
    expect(await mount({ resultCount: 4, rootTotal: null })).toBe('4 files')
    expect(await mount({ resultCount: 4, rootTotal: 13, searching: true })).toBe('4 files, all folders')
  })
})

describe('MediaToolbar count line while loading', () => {
  it('shows a busy status instead of an empty line until the count is known', async () => {
    const wrapper = await mountSuspended(MediaToolbar, {
      props: { view: 'grid', search: '', canUpload: false, canCreateFolder: false, loading: true },
    })
    onTestFinished(() => wrapper.unmount())

    const count = wrapper.get('[data-test="media-count"]')
    expect(count.text()).toBe('Loading…')
    expect(count.attributes('role')).toBe('status')
    expect(count.attributes('aria-busy')).toBe('true')

    await wrapper.setProps({ loading: false, resultCount: 2 })
    expect(count.text()).toBe('2 files')
    expect(count.attributes('aria-busy')).toBeUndefined()
  })
})

describe('MediaToolbar count line that does not fit', () => {
  it('can be focused and shows the whole line only while it is cut off', async () => {
    const wrapper = await mountSuspended(MediaToolbar, {
      props: { view: 'grid', search: '', canUpload: false, canCreateFolder: false, resultCount: 3 },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const summary = wrapper.get<HTMLElement>('.media-toolbar__summary')
    expect(summary.attributes('tabindex')).toBeUndefined()

    Object.defineProperty(summary.element, 'clientWidth', { configurable: true, value: 40 })
    Object.defineProperty(summary.element, 'scrollWidth', { configurable: true, value: 200 })
    await wrapper.setProps({ resultCount: 25, namesOnly: true })
    await vi.waitFor(() => expect(summary.attributes('tabindex')).toBe('0'))

    await keyboardFocus(summary)
    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain('25 files · Searched file names only'),
    )
  })
})

describe('MediaToolbar count line under a type filter', () => {
  const count = async (props: Record<string, unknown>) => {
    const wrapper = await mountSuspended(MediaToolbar, {
      props: { view: 'grid', search: '', canUpload: false, canCreateFolder: false, ...props },
    })
    onTestFinished(() => wrapper.unmount())
    return wrapper.get('[data-test="media-count"]').text()
  }

  it('names the listed type, so a picker for images says that only images are listed', async () => {
    expect(await count({ accept: 'image', typeFilter: 'image', resultCount: 1 })).toBe('1 image')
    expect(await count({ typeFilter: 'image', resultCount: 37, rootTotal: 40 })).toBe('37 images')
    expect(await count({ typeFilter: 'video', resultCount: 0 })).toBe('0 videos')
    expect(await count({ typeFilter: 'other', resultCount: 2 })).toBe('2 other files')
    expect(await count({ typeFilter: 'image', resultCount: 3, searching: true })).toBe('3 images, all folders')
    expect(await count({ typeFilter: 'all', resultCount: 3 })).toBe('3 files')
  })
})
