import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import type { AdminSchema, MediaItem, MediaVariantCounts } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import MediaCropEditor from './MediaCropEditor.vue'

function stubMatchMedia(matches: boolean) {
  const base: MediaQueryList = {
    matches,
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

beforeEach(() => stubMatchMedia(false))

interface Call { path: string, method: string, query?: unknown }

const { schema, api } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: ['images'],
    capabilities: {
      setMediaFraming: { method: 'PUT', path: '/media/:id/framing' },
      listMedia: { method: 'GET', path: '/media' },
    },
  }
  const api = {
    calls: [] as { path: string, method: string, query?: unknown }[],
    answer: (_call: { path: string, method: string, query?: unknown }): Promise<unknown> => Promise.resolve([]),
  }
  return { schema, api }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport('useAdminApi', () => () => (route: { method: string, path: string }, options?: { query?: unknown }) => {
  const call: Call = { path: route.path, method: route.method, query: options?.query }
  api.calls.push(call)
  return api.answer(call)
})

const RATIOS = [{ key: '1:1', sizes: ['avatar'], manual: false, fits: true, crop: null }]

function counts(done: number, pending: number): MediaVariantCounts {
  return { done, pending, error: 0, failed: 0 }
}

function photo(variantCounts: MediaVariantCounts, focus: MediaItem['framing']['focus'] = null): MediaItem {
  return {
    id: 'm1', filename: 'harbour.jpg', folder: '', contentType: 'image/jpeg', size: 1, path: '/media/m1/harbour.jpg', available: true,
    createdAt: 1, updatedAt: 1, provenance: { origin: 'human' }, width: 1200, height: 800,
    alt: 'A harbour at dusk', title: null, description: null, variants: [], variantCounts,
    focus: null, framing: { focus, crops: {}, width: 1200, height: 800, ratios: RATIOS },
  }
}

async function mountEditor(item: MediaItem) {
  const wrapper = await mountSuspended(MediaCropEditor, {
    attachTo: document.body,
    props: { open: true, item, 'onUpdate:open': (open: boolean) => { void wrapper.setProps({ open }) } },
  })
  await nextTick()
  return wrapper
}

const q = <T extends Element = HTMLElement>(selector: string) => document.body.querySelector<T>(selector)
const button = (label: string) => Array.from(document.body.querySelectorAll<HTMLElement>('button')).find((b) => b.textContent?.trim() === label)
const rendering = () => q('[data-test="crop-rendering"]')?.textContent?.trim() ?? null

async function saveFocus(): Promise<void> {
  q('.ui-rect-select__surface')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  await nextTick()
  button(en['common.save'])?.click()
}

describe('MediaCropEditor while variants render', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    api.calls = []
    schema.features = ['images']
    api.answer = () => Promise.resolve([])
  })

  it('says that variants are generated while the save request runs and shows nothing before', async () => {
    let answer: (item: MediaItem) => void = () => {}
    api.answer = (call) => (call.method === 'PUT' ? new Promise((resolve) => { answer = resolve }) : Promise.resolve([]))
    const wrapper = await mountEditor(photo(counts(2, 0)))

    expect(rendering()).toBeNull()
    await saveFocus()
    await vi.waitFor(() => expect(rendering()).toBe(en['mediaCrop.generating']))
    expect(button(en['common.save'])?.getAttribute('aria-busy')).toBe('true')

    answer(photo(counts(2, 0), { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }))
    await vi.waitFor(() => expect(wrapper.emitted('update:open')).toContainEqual([false]))
    expect(rendering()).toBeNull()
    wrapper.unmount()
  })

  it('stays open with the variant progress after the save until the last variant is done, then closes', async () => {
    const saved = photo(counts(1, 2), { x: 0.25, y: 0.25, w: 0.5, h: 0.5 })
    let listed = counts(1, 2)
    api.answer = (call) => {
      if (call.method === 'PUT') return Promise.resolve(saved)
      if (call.path === '/media') return Promise.resolve({ items: [{ ...saved, variantCounts: listed }] })
      return Promise.resolve([])
    }
    const wrapper = await mountEditor(photo(counts(3, 0)))

    await saveFocus()
    await vi.waitFor(() => expect(wrapper.emitted('saved')).toEqual([[saved]]))
    await vi.waitFor(() => expect(rendering()).toBe('Generating variants (1 of 3)'))
    expect(wrapper.emitted('update:open')).toBeUndefined()
    expect(button(en['common.close'])).toBeDefined()
    expect(button(en['common.save'])?.getAttribute('aria-busy')).toBe('true')
    expect(q('.ui-rect-select__surface')?.getAttribute('aria-disabled')).toBe('true')

    listed = counts(3, 0)
    await vi.waitFor(() => expect(wrapper.emitted('update:open')).toContainEqual([false]), { timeout: 4000 })
    expect(api.calls.some((call) => call.path === '/media' && call.query !== undefined)).toBe(true)
    wrapper.unmount()
  })

  it('lets the editor be closed while variants render without asking to discard', async () => {
    const saved = photo(counts(0, 2), { x: 0.25, y: 0.25, w: 0.5, h: 0.5 })
    api.answer = (call) => Promise.resolve(call.method === 'PUT' ? saved : { items: [saved] })
    const wrapper = await mountEditor(photo(counts(2, 0)))
    const confirmed = vi.spyOn(window, 'confirm').mockReturnValue(false)

    await saveFocus()
    await vi.waitFor(() => expect(rendering()).toBe('Generating variants (0 of 2)'))
    button(en['common.close'])?.click()

    await vi.waitFor(() => expect(wrapper.emitted('update:open')).toContainEqual([false]))
    expect(confirmed).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('closes right after the save without the images feature, which has nothing to follow', async () => {
    schema.features = []
    const saved = photo(counts(0, 2), { x: 0.25, y: 0.25, w: 0.5, h: 0.5 })
    api.answer = (call) => Promise.resolve(call.method === 'PUT' ? saved : [])
    const wrapper = await mountEditor(photo(counts(2, 0)))

    await saveFocus()
    await vi.waitFor(() => expect(wrapper.emitted('update:open')).toContainEqual([false]))
    expect(rendering()).toBeNull()
    wrapper.unmount()
  })
})
