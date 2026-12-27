import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError, getQuery } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { computed } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, MediaItem, ReferenceTo } from '#kestrel-admin/types/api'
import { chooseOption } from '../utils/__fixtures__/select'
import MediaLibrary from './MediaLibrary.vue'
import { serveReadablePages } from '../utils/__fixtures__/readable-pages'
import { useSchema } from '#kestrel-admin/composables/useSchema'

const baseCapabilities: AdminSchema['capabilities'] = {
  listMediaFolders: { method: 'GET', path: '/media/folders' },
  listMedia: { method: 'GET', path: '/media' },
  getMedia: { method: 'GET', path: '/media/:id' },
  mediaReferrersMany: { method: 'GET', path: '/admin/references/to/media' },
  mediaReferrers: { method: 'GET', path: '/admin/references/to/media/:id' },
}
const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: ['references'],
  capabilities: { ...baseCapabilities },
}
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

function media(id: string, filename: string): MediaItem {
  return {
    id,
    filename,
    folder: '',
    contentType: 'image/jpeg',
    size: 7680,
    path: `/media/${id}/${filename}`,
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
    variantCounts: { done: 0, pending: 0, error: 0, failed: 0 },
    focus: null,
    framing: { focus: null, crops: {}, width: null, height: null, ratios: [] },
  }
}

const page = (id: string, field = 'hero'): ReferenceTo => ({ type: 'pages', id, fields: [field] })
const text = (key: keyof typeof en, n: number) => en[key].replace('{n}', String(n))

const unregisterAll: (() => void)[] = []
let files: MediaItem[] = []
let referrers: Record<string, ReferenceTo[]> = {}
let lookups: string[][] = []
let singleLookups: string[] = []
let lookupFails = false

beforeEach(async () => {
  files = []
  referrers = {}
  lookups = []
  singleLookups = []
  lookupFails = false
  schema.capabilities = { ...baseCapabilities }
  unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregisterAll.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))
  unregisterAll.push(registerEndpoint('/api/media/folders', { method: 'GET', handler: () => [] }))
  unregisterAll.push(
    registerEndpoint('/api/media', {
      method: 'GET',
      handler: (event) => {
        const query = getQuery(event)
        const offset = Number(query.offset ?? 0)
        const limit = Number(query.limit ?? 25)
        return { items: files.slice(offset, offset + limit), total: files.length }
      },
    }),
  )
  unregisterAll.push(
    registerEndpoint('/api/admin/references/to/media', {
      method: 'GET',
      handler: (event) => {
        const ids = String(getQuery(event).ids ?? '')
          .split(',')
          .filter(Boolean)
        lookups.push(ids)
        if (lookupFails) throw createError({ statusCode: 500 })
        return { referrers: Object.fromEntries(ids.filter((id) => referrers[id]).map((id) => [id, referrers[id]])) }
      },
    }),
  )
  await useSchema().load()
})

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

async function settle(done: () => boolean): Promise<void> {
  while (!done()) await new Promise((resolve) => setTimeout(resolve, 0))
  await flushPromises()
}

async function mountLibrary(props: Record<string, unknown> = {}) {
  const wrapper = await mountSuspended(MediaLibrary, { props, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

describe('MediaLibrary use of each file', () => {
  it('asks for the use of a listed page of up to 200 files in one request', async () => {
    for (const count of [3, 25]) {
      lookups = []
      files = Array.from({ length: count }, (_, i) => media(`f${i}`, `file-${i}.jpg`))
      const wrapper = await mountLibrary()
      await vi.waitFor(() => expect(wrapper.findAll('[data-test="media-usage"]')).toHaveLength(count))
      expect(lookups).toHaveLength(1)
      expect(lookups[0]).toHaveLength(count)
      wrapper.unmount()
    }
  })

  it('reads the largest page of 200 files with one lookup of 200 ids', async () => {
    files = Array.from({ length: 201 }, (_, i) => media(`f${i}`, `file-${i}.jpg`))
    const wrapper = await mountLibrary()
    await settle(() => wrapper.findAll('[data-test="media-usage"]').length === 25)
    lookups = []
    await chooseOption(wrapper.get(`[role="combobox"][aria-label="${en['list.perPage']}"]`).element, '200')
    await settle(() => wrapper.findAll('[data-test="media-usage"]').length === 200)
    expect(lookups.map((ids) => ids.length)).toEqual([200])
  })

  it('keeps the page size selector when the chosen size shows everything on one page', async () => {
    files = Array.from({ length: 60 }, (_, i) => media(`f${i}`, `file-${i}.jpg`))
    const wrapper = await mountLibrary()
    const perPageSelector = `[role="combobox"][aria-label="${en['list.perPage']}"]`
    const perPage = () => wrapper.get(perPageSelector)
    await settle(() => wrapper.findAll('[data-test="media-usage"]').length === 25)
    await chooseOption(perPage().element, '100')
    await settle(() => wrapper.findAll('[data-test="media-usage"]').length === 60)
    expect(wrapper.findAll('[data-test="media-usage"]')).toHaveLength(60)
    expect(wrapper.find(perPageSelector).exists()).toBe(true)
    await chooseOption(perPage().element, '25')
    await settle(() => wrapper.findAll('[data-test="media-usage"]').length === 25)
    wrapper.unmount()
  })

  it('never reads a failed lookup as unused: no marks, an empty unused filter, a warning and a disabled filter', async () => {
    files = [media('f1', 'used.jpg'), media('f2', 'free.jpg')]
    referrers = { f1: [page('p1')] }
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.findAll('[data-test="media-usage"]')).toHaveLength(2))
    await chooseOption(wrapper.get('[data-test="media-usage-filter"]').element, en['media.usage.filterUnused'])
    expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true)

    lookupFails = true
    window.dispatchEvent(new Event('focus'))
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-usage-failed"]').exists()).toBe(true))

    expect(wrapper.find('[data-test="media-usage"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-test^="file-"]')).toHaveLength(0)
    expect(wrapper.find('.media-usage-mark--unused').exists()).toBe(false)
    expect(wrapper.get('[data-test="media-usage-empty"]').text()).toContain(en['media.usage.filterUnknown'])
    expect(wrapper.find('[data-test="media-filter-reset"]').exists()).toBe(true)
    expect(wrapper.get('[data-test="media-usage-failed"]').text()).toContain(en['media.usage.listFailed'])
    expect(wrapper.get('[data-test="media-usage-failed"]').text()).toContain(en['error.idSegment'].split('{')[0])
    expect(wrapper.get<HTMLButtonElement>('[data-test="media-usage-filter"]').element.disabled).toBe(true)
    expect(wrapper.get('[data-test="media-usage-filter"]').attributes('aria-describedby')).toBe('media-usage-failed')
  })

  it('reads the use again when the window regains focus', async () => {
    files = [media('f1', 'file.jpg')]
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.get('[data-test="media-usage"]').text()).toContain(en['media.usage.none']))

    referrers = { f1: [page('p1')] }
    window.dispatchEvent(new Event('focus'))
    await vi.waitFor(() => expect(wrapper.get('[data-test="media-usage"]').text()).toContain(en['media.usage.count']))
    expect(lookups).toHaveLength(2)
  })

  it('reserves the line of each mark while the use loads', async () => {
    files = [media('f1', 'file.jpg')]
    let release: () => void = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    unregisterAll.push(
      registerEndpoint('/api/admin/references/to/media', {
        method: 'GET',
        handler: async () => {
          await held
          return { referrers: {} }
        },
      }),
    )
    const wrapper = await mountLibrary()
    await vi.waitFor(() =>
      expect(wrapper.find('[data-test="file-f1"] [data-test="media-usage-pending"]').exists()).toBe(true),
    )
    await vi.waitFor(() => expect(wrapper.get('[data-test="media-count"]').text()).toBe('1 file · 1 in total'))
    release()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"] [data-test="media-usage"]').exists()).toBe(true))
    expect(wrapper.find('[data-test="media-usage-pending"]').exists()).toBe(false)
  })

  it('marks used and unused files in the grid with words, counting each page once', async () => {
    files = [media('f1', 'used.jpg'), media('f2', 'free.jpg'), media('f3', 'once.jpg')]
    referrers = { f1: [page('p1'), page('p1', 'body'), page('p2')], f3: [page('p1')] }
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.findAll('[data-test="media-usage"]')).toHaveLength(3))

    const mark = (id: string) => wrapper.get(`[data-test="file-${id}"] [data-test="media-usage"]`)
    expect(mark('f1').text()).toContain(text('media.usage.shortPlural', 2))
    expect(mark('f1').text()).toContain(text('media.usage.countPlural', 2))
    expect(mark('f2').text()).toContain(en['media.usage.none'])
    expect(mark('f3').text()).toContain(en['media.usage.short'])
    expect(mark('f3').text()).toContain(en['media.usage.count'])
  })

  it('shows the use as a column of the table', async () => {
    localStorage.setItem('kestrel-media-view', 'table')
    onTestFinished(() => localStorage.removeItem('kestrel-media-view'))
    files = [media('f1', 'used.jpg'), media('f2', 'free.jpg')]
    referrers = { f1: [page('p1'), page('p2')] }
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.findAll('.media-table__col-usage [data-test="media-usage"]')).toHaveLength(2))

    expect(wrapper.findAll('th').map((th) => th.text())).toContain(en['media.usage.column'])
    expect(wrapper.get('[data-test="row-file-f1"] .media-table__col-usage').text()).toContain(
      text('media.usage.countPlural', 2),
    )
    expect(wrapper.get('[data-test="row-file-f2"] .media-table__col-usage').text()).toContain(en['media.usage.none'])
  })

  it('filters the listed page to used or unused files, and says when none matches', async () => {
    files = [media('f1', 'used.jpg'), media('f2', 'free.jpg')]
    referrers = { f1: [page('p1')] }
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.findAll('[data-test="media-usage"]')).toHaveLength(2))

    const filter = wrapper.get('[data-test="media-usage-filter"]').element
    await chooseOption(filter, en['media.usage.filterUnused'])
    expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true)
    expect(wrapper.get('[data-test="media-count"]').text()).toBe(
      en['mediaToolbar.resultCountFilteredPlural'].replace('{shown}', '1').replace('{n}', '2'),
    )

    await chooseOption(filter, en['media.usage.filterUsed'])
    expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(false)

    await chooseOption(filter, en['media.usage.filterAll'])
    expect(wrapper.findAll('[data-test^="file-"]')).toHaveLength(2)
    expect(lookups).toHaveLength(1)
  })

  it('counts the filtered files against the listed page when the list has more pages', async () => {
    files = Array.from({ length: 30 }, (_, i) => media(`f${i}`, `file-${i}.jpg`))
    referrers = { f0: [page('p1')], f1: [page('p2')] }
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.findAll('[data-test="media-usage"]')).toHaveLength(25))
    await chooseOption(wrapper.get('[data-test="media-usage-filter"]').element, en['media.usage.filterUsed'])

    const count = wrapper.get('[data-test="media-count"]')
    expect(count.text()).toBe(
      en['mediaToolbar.resultCountFilteredPagePlural'].replace('{shown}', '2').replace('{n}', '25'),
    )
    expect(wrapper.get('[data-test="media-usage-filter"]').attributes('aria-describedby')).toBe(count.attributes('id'))
  })

  it('offers no use filter and no marks without the bulk lookup', async () => {
    delete schema.capabilities.mediaReferrersMany
    files = [media('f1', 'used.jpg')]
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))

    expect(wrapper.find('[data-test="media-usage-filter"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="media-usage"]').exists()).toBe(false)
    expect(lookups).toEqual([])
  })
})

describe('MediaViewer use section', () => {
  it('names the usage filter that leaves no file and offers to reset it', async () => {
    files = [media('f1', 'used.jpg')]
    referrers = { f1: [page('p1')] }
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.findAll('[data-test="media-usage"]')).toHaveLength(1))

    await chooseOption(wrapper.get('[data-test="media-usage-filter"]').element, en['media.usage.filterUnused'])
    await vi.waitFor(() =>
      expect(wrapper.get('[data-test="media-usage-empty"]').text()).toContain(en['media.usage.filterEmptyUnused']),
    )

    await wrapper.get('[data-test="media-filter-reset"]').trigger('click')

    await vi.waitFor(() => expect(wrapper.find('[data-test="media-usage-empty"]').exists()).toBe(false))
    expect(wrapper.findAll('[data-test="media-usage"]')).toHaveLength(1)
  })

  it('lists the pages that use the file, with links into the editor', async () => {
    onTestFinished(serveReadablePages(schema, 'p1', 'p2'))
    files = [media('f1', 'used.jpg')]
    referrers = { f1: [page('p1'), page('p2')] }
    unregisterAll.push(
      registerEndpoint('/api/admin/references/to/media/f1', {
        method: 'GET',
        handler: () => {
          singleLookups.push('f1')
          return { referrers: referrers.f1 }
        },
      }),
    )
    unregisterAll.push(registerEndpoint('/api/media/f1', { method: 'GET', handler: () => files[0] }))
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))

    await wrapper.get('[data-test="file-f1"]').trigger('dblclick')
    const section = await vi.waitFor(() => {
      const found = document.body.querySelector('[data-test="media-usage-section"]')
      if (!found?.querySelector('a')) throw new Error('no usage links yet')
      return found
    })
    expect(section.querySelector('h3')?.textContent).toBe(text('media.usage.countPlural', 2))
    expect(section.querySelector('h3')?.getAttribute('data-test')).toBe('media-usage-count')
    expect(section.querySelector('.ui-reference-list')?.classList).toContain('ui-reference-list--rows')
    expect(
      Array.from(section.querySelectorAll('a'))
        .map((a) => a.getAttribute('href'))
        .sort(),
    ).toEqual(['/admin/pages/p1', '/admin/pages/p2'])
    expect(singleLookups).toEqual(['f1'])
  })

  it('shows the loading text of the kit while the pages that use a file are read', async () => {
    files = [media('f1', 'used.jpg')]
    let release: (value: unknown) => void = () => {}
    const held = new Promise((resolve) => {
      release = resolve
    })
    unregisterAll.push(registerEndpoint('/api/admin/references/to/media/f1', { method: 'GET', handler: () => held }))
    unregisterAll.push(registerEndpoint('/api/media/f1', { method: 'GET', handler: () => files[0] }))
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))

    await wrapper.get('[data-test="file-f1"]').trigger('dblclick')
    await vi.waitFor(() => {
      const loading = document.body.querySelector('[data-test="media-usage-section"] .ui-loading-text')
      expect(loading?.getAttribute('role')).toBe('status')
      expect(loading?.textContent?.trim()).toBe(en['media.usage.loading'])
    })
    release({ referrers: [] })
  })

  it('says a file is not used when no page refers to it', async () => {
    files = [media('f2', 'free.jpg')]
    unregisterAll.push(
      registerEndpoint('/api/admin/references/to/media/f2', { method: 'GET', handler: () => ({ referrers: [] }) }),
    )
    unregisterAll.push(registerEndpoint('/api/media/f2', { method: 'GET', handler: () => files[0] }))
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))

    await wrapper.get('[data-test="file-f2"]').trigger('dblclick')
    await vi.waitFor(() =>
      expect(
        document.body.querySelector('[data-test="media-usage-section"] [data-test="media-usage-count"]')?.textContent,
      ).toBe(en['media.usage.none']),
    )
    expect(document.body.querySelector('[data-test="media-usage-section"] a')).toBeNull()
  })

  it('warns when the use of a file could not be read and reads it again on request', async () => {
    files = [media('f3', 'any.jpg')]
    let fail = true
    unregisterAll.push(
      registerEndpoint('/api/admin/references/to/media/f3', {
        method: 'GET',
        handler: () => {
          if (fail) throw createError({ statusCode: 500 })
          return { referrers: [page('p1')] }
        },
      }),
    )
    unregisterAll.push(registerEndpoint('/api/media/f3', { method: 'GET', handler: () => files[0] }))
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f3"]').exists()).toBe(true))

    await wrapper.get('[data-test="file-f3"]').trigger('dblclick')
    const alert = await vi.waitFor(() => {
      const found = document.body.querySelector<HTMLElement>('[data-test="media-usage-section-failed"]')
      if (!found) throw new Error('no warning yet')
      return found
    })
    expect(alert.classList).toContain('ui-alert--warning')
    expect(alert.textContent).toContain(en['media.usage.failed'])
    expect(alert.textContent).toContain(en['error.idSegment'].split('{')[0])
    fail = false
    alert.querySelector<HTMLButtonElement>('.ui-alert__actions button')?.click()
    await vi.waitFor(() =>
      expect(
        document.body.querySelector('[data-test="media-usage-section"] [data-test="media-usage-count"]')?.textContent,
      ).toBe(en['media.usage.count']),
    )
  })
})
