import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import type { AdminSchema, MediaItem, MediaVariantCounts } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useToast } from '../composables/useToast'
import MediaCropEditor from './MediaCropEditor.vue'
import { currentQuestion } from '../composables/useConfirmQuestion'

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

interface Call {
  path: string
  method: string
  query?: unknown
}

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
    calls: [] as { path: string; method: string; query?: unknown }[],
    answer: (_call: { path: string; method: string; query?: unknown }): Promise<unknown> => Promise.resolve([]),
  }
  return { schema, api }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport('useAdminApi', () => () => (route: { method: string; path: string }, options?: { query?: unknown }) => {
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
    id: 'm1',
    filename: 'harbour.jpg',
    folder: '',
    contentType: 'image/jpeg',
    size: 1,
    path: '/media/m1/harbour.jpg',
    available: true,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'human' },
    textOrigin: { alt: null, description: null, title: null },
    width: 1200,
    height: 800,
    alt: 'A harbour at dusk',
    title: null,
    description: null,
    variants: [],
    variantCounts,
    focus: null,
    framing: { updatedAt: null, focus, crops: {}, width: 1200, height: 800, ratios: RATIOS },
  }
}

async function mountEditor(item: MediaItem) {
  const wrapper = await mountSuspended(MediaCropEditor, {
    attachTo: document.body,
    props: {
      open: true,
      item,
      'onUpdate:open': (open: boolean) => {
        void wrapper.setProps({ open })
      },
    },
  })
  await nextTick()
  return wrapper
}

const q = <T extends Element = HTMLElement>(selector: string) => document.body.querySelector<T>(selector)
const button = (label: string) =>
  Array.from(document.body.querySelectorAll<HTMLElement>('button')).find((b) => b.textContent?.trim() === label)
const rendering = () => q('[data-test="crop-rendering"]')?.textContent?.trim() ?? null
const puts = () => api.calls.filter((call) => call.method === 'PUT').length
const lists = () => api.calls.filter((call) => call.path === '/media' && call.query !== undefined).length
const liveStatus = () => q('.media-crop > .ui-live-status')?.textContent?.trim() ?? null
const toasts = () => useToast().items.map((toast) => [toast.type, toast.message])
const FOCUS = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }

async function saveFocus(): Promise<void> {
  q('.ui-rect-select__surface')?.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
  )
  await nextTick()
  button(en['common.save'])?.click()
}

describe('MediaCropEditor while variants render', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    api.calls = []
    schema.features = ['images']
    delete schema.capabilities.imagesStatus
    delete schema.capabilities.retryFailedImages
    api.answer = () => Promise.resolve([])
    useToast().clear()
  })

  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    vi.restoreAllMocks()
  })

  it('says that the crop is saved while the request runs, then that variants are generated, and shows nothing before', async () => {
    let answer: (item: MediaItem) => void = () => {}
    api.answer = (call) =>
      call.method === 'PUT'
        ? new Promise((resolve) => {
            answer = resolve
          })
        : Promise.resolve([])
    const wrapper = await mountEditor(photo(counts(2, 0)))

    expect(rendering()).toBe('')
    await saveFocus()
    await vi.waitFor(() => expect(rendering()).toBe(en['mediaCrop.saving']))
    expect(button(en['common.save'])?.getAttribute('aria-busy')).toBe('true')

    answer(photo(counts(2, 0), FOCUS))
    await vi.waitFor(() => expect(wrapper.emitted('update:open')).toContainEqual([false]))
    wrapper.unmount()
  })

  it('switches from the saving text to the generating text once the save is answered with pending variants', async () => {
    let answer: (item: MediaItem) => void = () => {}
    api.answer = (call) =>
      call.method === 'PUT'
        ? new Promise((resolve) => {
            answer = resolve
          })
        : Promise.resolve({ items: [] })
    const wrapper = await mountEditor(photo(counts(3, 0)))

    await saveFocus()
    await vi.waitFor(() => expect(rendering()).toBe(en['mediaCrop.saving']))
    answer(photo(counts(1, 2), FOCUS))
    await vi.waitFor(() => expect(rendering()).toBe('Crop saved. Generating variants (1 of 3)'))
    wrapper.unmount()
  })

  it('puts the progress text directly before the Save button, outside any live region', async () => {
    const wrapper = await mountEditor(photo(counts(2, 0)))
    const text = q('[data-test="crop-rendering"]')
    expect(text?.nextElementSibling).toBe(button(en['common.save']))
    expect(text?.getAttribute('role')).toBeNull()
    expect(text?.closest('[aria-live], [role="status"], [role="alert"]')).toBeNull()
    wrapper.unmount()
  })

  it('stays open with the variant progress after the save until the last variant is done, then closes', async () => {
    const saved = photo(counts(1, 2), FOCUS)
    let listed = counts(1, 2)
    api.answer = (call) => {
      if (call.method === 'PUT') return Promise.resolve(saved)
      if (call.path === '/media') return Promise.resolve({ items: [{ ...saved, variantCounts: listed }] })
      return Promise.resolve([])
    }
    const wrapper = await mountEditor(photo(counts(3, 0)))

    await saveFocus()
    await vi.waitFor(() => expect(wrapper.emitted('saved')).toEqual([[saved]]))
    await vi.waitFor(() => expect(rendering()).toBe('Crop saved. Generating variants (1 of 3)'))
    expect(wrapper.emitted('update:open')).toBeUndefined()
    expect(button(en['common.close'])).toBeDefined()
    expect(button(en['common.save'])?.getAttribute('aria-busy')).toBe('true')
    expect(q('.ui-rect-select__surface')?.getAttribute('aria-disabled')).toBe('true')

    listed = counts(3, 0)
    await vi.waitFor(() => expect(wrapper.emitted('update:open')).toContainEqual([false]))
    expect(api.calls.some((call) => call.path === '/media' && call.query !== undefined)).toBe(true)
    wrapper.unmount()
  })

  it('lets the editor be closed while variants render without asking to discard', async () => {
    const saved = photo(counts(0, 2), FOCUS)
    api.answer = (call) => Promise.resolve(call.method === 'PUT' ? saved : { items: [saved] })
    const wrapper = await mountEditor(photo(counts(2, 0)))

    await saveFocus()
    await vi.waitFor(() => expect(rendering()).toBe('Crop saved. Generating variants (0 of 2)'))
    button(en['common.close'])?.click()

    await vi.waitFor(() => expect(wrapper.emitted('update:open')).toContainEqual([false]))
    expect(currentQuestion()).toBeNull()
    wrapper.unmount()
  })

  it('closes right after the save without the images feature, which has nothing to follow', async () => {
    schema.features = []
    const saved = photo(counts(0, 2), FOCUS)
    api.answer = (call) => Promise.resolve(call.method === 'PUT' ? saved : [])
    const wrapper = await mountEditor(photo(counts(2, 0)))

    await saveFocus()
    await vi.waitFor(() => expect(wrapper.emitted('update:open')).toContainEqual([false]))
    expect(rendering()).toBeNull()
    wrapper.unmount()
  })
  it('raises no toast while the editor follows the variants, then says how it ended when it closes', async () => {
    const saved = photo(counts(1, 2), FOCUS)
    let listed = counts(1, 2)
    api.answer = (call) => {
      if (call.method === 'PUT') return Promise.resolve(saved)
      return call.path === '/media'
        ? Promise.resolve({ items: [{ ...saved, variantCounts: listed }] })
        : Promise.resolve([])
    }
    const wrapper = await mountEditor(photo(counts(3, 0)))

    await saveFocus()
    await vi.waitFor(() => expect(rendering()).toBe('Crop saved. Generating variants (1 of 3)'))
    expect(toasts()).toEqual([])

    listed = counts(3, 0)
    await vi.waitFor(() => expect(wrapper.emitted('update:open')).toContainEqual([false]))
    expect(toasts()).toEqual([['success', en['mediaCrop.rendered']]])
    wrapper.unmount()
  })

  it('says that some variants failed when the rendering ends with errors', async () => {
    const saved = photo(counts(1, 2), FOCUS)
    api.answer = (call) => {
      if (call.method === 'PUT') return Promise.resolve(saved)
      return call.path === '/media'
        ? Promise.resolve({ items: [{ ...saved, variantCounts: { done: 1, pending: 0, error: 2, failed: 0 } }] })
        : Promise.resolve([])
    }
    const wrapper = await mountEditor(photo(counts(3, 0)))

    const warning = vi.spyOn(useToast(), 'warning')
    await saveFocus()
    await vi.waitFor(() => expect(wrapper.emitted('update:open')).toContainEqual([false]))
    expect(toasts()).toEqual([['warning', en['mediaCrop.renderFailedAsk']]])
    expect(warning).toHaveBeenCalledWith(en['mediaCrop.renderFailedAsk'], 0)
    warning.mockRestore()
    wrapper.unmount()
  })

  it('points to the retry under System when the editor may retry failed variants, and to an administrator otherwise', async () => {
    const saved = photo(counts(1, 2), FOCUS)
    api.answer = (call) => {
      if (call.method === 'PUT') return Promise.resolve(saved)
      return call.path === '/media'
        ? Promise.resolve({ items: [{ ...saved, variantCounts: { done: 1, pending: 0, error: 2, failed: 0 } }] })
        : Promise.resolve([])
    }
    const asker = await mountEditor(photo(counts(3, 0)))
    await saveFocus()
    await vi.waitFor(() => expect(asker.emitted('update:open')).toContainEqual([false]))
    expect(toasts()).toEqual([['warning', en['mediaCrop.renderFailedAsk']]])
    asker.unmount()

    useToast().clear()
    schema.capabilities.imagesStatus = { method: 'GET', path: '/images/status' }
    schema.capabilities.retryFailedImages = { method: 'POST', path: '/images/retry' }
    const retrier = await mountEditor(photo(counts(3, 0)))
    await saveFocus()
    await vi.waitFor(() => expect(retrier.emitted('update:open')).toContainEqual([false]))
    expect(toasts()).toEqual([['warning', en['mediaCrop.renderFailed']]])
    expect(en['mediaCrop.renderFailed']).toContain('System')
    retrier.unmount()
  })

  async function stallRendering() {
    const saved = photo(counts(1, 2), FOCUS)
    api.answer = (call) => {
      if (call.method === 'PUT') return Promise.resolve(saved)
      return call.path === '/media'
        ? Promise.resolve({ items: [{ ...saved, variantCounts: counts(1, 2) }] })
        : Promise.resolve([])
    }
    const wrapper = await mountEditor(photo(counts(3, 0)))

    await saveFocus()
    await vi.waitFor(() => expect(api.calls.some((call) => call.path === '/media')).toBe(true))
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 11 * 60 * 1000)
    await vi.waitFor(() => expect(wrapper.emitted('update:open')).toContainEqual([false]))
    return wrapper
  }

  it('says that the rendering takes longer than expected and leaves the check to an administrator without the image tools', async () => {
    const wrapper = await stallRendering()
    expect(toasts()).toEqual([['warning', en['mediaCrop.renderStalledAsk']]])
    wrapper.unmount()
  })

  it('points to the status under System when the editor may check and retry the variants of a stalled rendering', async () => {
    schema.capabilities.imagesStatus = { method: 'GET', path: '/images/status' }
    schema.capabilities.retryFailedImages = { method: 'POST', path: '/images/retry' }
    const wrapper = await stallRendering()
    expect(toasts()).toEqual([['warning', en['mediaCrop.renderStalled']]])
    expect(en['mediaCrop.renderStalled']).toContain('System')
    wrapper.unmount()
  })

  it('keeps the notice of a slow rendering until it is dismissed, as nothing else says it', async () => {
    const wrapper = await stallRendering()
    await new Promise((resolve) => setTimeout(resolve, 5000))
    expect(toasts()).toEqual([['warning', en['mediaCrop.renderStalledAsk']]])
    wrapper.unmount()
  })

  it('confirms the save in a toast when it is closed while variants render, and when there is nothing to follow', async () => {
    const saved = photo(counts(0, 2), FOCUS)
    api.answer = (call) => Promise.resolve(call.method === 'PUT' ? saved : { items: [saved] })
    const wrapper = await mountEditor(photo(counts(2, 0)))

    await saveFocus()
    await vi.waitFor(() => expect(rendering()).toBe('Crop saved. Generating variants (0 of 2)'))
    expect(toasts()).toEqual([])
    button(en['common.close'])?.click()
    await vi.waitFor(() => expect(wrapper.emitted('update:open')).toContainEqual([false]))
    expect(toasts()).toEqual([['success', en['mediaCrop.saved']]])
    wrapper.unmount()

    useToast().clear()
    schema.features = []
    const plain = await mountEditor(photo(counts(2, 0)))
    await saveFocus()
    await vi.waitFor(() => expect(plain.emitted('update:open')).toContainEqual([false]))
    expect(toasts()).toEqual([['success', en['mediaCrop.saved']]])
    plain.unmount()
  })

  it('announces the phase changes but not the counter', async () => {
    const saved = photo(counts(1, 2), FOCUS)
    let listed = counts(1, 2)
    let answer: (item: MediaItem) => void = () => {}
    api.answer = (call) => {
      if (call.method === 'PUT')
        return new Promise((resolve) => {
          answer = resolve
        })
      return call.path === '/media'
        ? Promise.resolve({ items: [{ ...saved, variantCounts: listed }] })
        : Promise.resolve([])
    }
    const wrapper = await mountEditor(photo(counts(3, 0)))

    expect(liveStatus()).toBe('')
    await saveFocus()
    await vi.waitFor(() => expect(liveStatus()).toBe(en['mediaCrop.saving']))
    answer(saved)
    await vi.waitFor(() => expect(rendering()).toBe('Crop saved. Generating variants (1 of 3)'))
    expect(liveStatus()).toBe(`Crop saved. ${en['mediaCrop.generating']}`)

    listed = counts(2, 1)
    await vi.waitFor(() => expect(rendering()).toBe('Crop saved. Generating variants (2 of 3)'))
    expect(liveStatus()).toBe(`Crop saved. ${en['mediaCrop.generating']}`)
    expect(liveStatus()).not.toMatch(/\d/)
    wrapper.unmount()
  })

  it('announces a failed save request through the live region', async () => {
    api.answer = (call) =>
      call.method === 'PUT'
        ? Promise.reject(Object.assign(new Error('boom'), { status: 500, name: 'ApiError', data: { error: 'boom' } }))
        : Promise.resolve([])
    const wrapper = await mountEditor(photo(counts(2, 0)))
    const scrolled = vi.fn()
    Object.defineProperty(Element.prototype, 'scrollIntoView', { value: scrolled, configurable: true })

    await saveFocus()
    await vi.waitFor(() => expect(liveStatus()).not.toBe(en['mediaCrop.saving']))
    expect(liveStatus()).not.toBe('')
    expect(q('[data-test="crop-error"]')?.textContent).toContain(en['reason.serverError'])
    expect(liveStatus()).toContain(en['reason.serverError'])
    expect(scrolled).toHaveBeenCalledTimes(1)
    expect(wrapper.emitted('update:open')).toBeUndefined()
    expect(document.activeElement).toBe(button(en['common.save']))
    expect(button(en['common.save'])?.getAttribute('aria-busy')).toBeNull()
    wrapper.unmount()
  })

  it('sends a single request when Save is clicked again while the editor waits', async () => {
    let answer: (item: MediaItem) => void = () => {}
    const saved = photo(counts(1, 2), FOCUS)
    api.answer = (call) => {
      if (call.method === 'PUT')
        return new Promise((resolve) => {
          answer = resolve
        })
      return call.path === '/media' ? Promise.resolve({ items: [saved] }) : Promise.resolve([])
    }
    const wrapper = await mountEditor(photo(counts(3, 0)))

    await saveFocus()
    await vi.waitFor(() => expect(rendering()).toBe(en['mediaCrop.saving']))
    button(en['common.save'])?.click()
    button(en['common.save'])?.click()
    expect(puts()).toBe(1)

    answer(saved)
    await vi.waitFor(() => expect(rendering()).toBe('Crop saved. Generating variants (1 of 3)'))
    button(en['common.save'])?.click()
    await nextTick()
    expect(puts()).toBe(1)
    wrapper.unmount()
  })

  it('stops following the variants once the editor is closed while they render', async () => {
    const saved = photo(counts(0, 2), FOCUS)
    api.answer = (call) => Promise.resolve(call.method === 'PUT' ? saved : { items: [saved] })
    const wrapper = await mountEditor(photo(counts(2, 0)))

    await saveFocus()
    await vi.waitFor(() => expect(lists()).toBeGreaterThan(0))
    button(en['common.close'])?.click()
    await vi.waitFor(() => expect(wrapper.emitted('update:open')).toContainEqual([false]))
    const before = lists()
    await new Promise((resolve) => setTimeout(resolve, 2500))
    expect(lists()).toBe(before)
    wrapper.unmount()
  })

  it('does not let the variants of an image closed earlier end the wait for the next one', async () => {
    const first = photo(counts(0, 2), FOCUS)
    const second = { ...photo(counts(0, 2), FOCUS), id: 'm2' }
    let firstDone = false
    let secondDone = false
    api.answer = (call) => {
      if (call.method === 'PUT') return Promise.resolve(call.path.includes('m2') ? second : first)
      const ids =
        new URLSearchParams(Object.entries(call.query ?? {}).map(([k, v]) => [k, String(v)])).get('ids')?.split(',') ??
        []
      const items = ids.map((id) =>
        id === 'm2'
          ? { ...second, variantCounts: secondDone ? counts(2, 0) : counts(0, 2) }
          : { ...first, variantCounts: firstDone ? counts(2, 0) : counts(0, 2) },
      )
      return Promise.resolve({ items })
    }
    const wrapper = await mountEditor(photo(counts(2, 0)))

    await saveFocus()
    await vi.waitFor(() => expect(lists()).toBeGreaterThan(0))
    button(en['common.close'])?.click()
    await vi.waitFor(() => expect(wrapper.emitted('update:open')).toContainEqual([false]))
    firstDone = true
    useToast().clear()

    await wrapper.setProps({ item: { ...photo(counts(2, 0)), id: 'm2' }, open: true })
    await nextTick()
    await saveFocus()
    await vi.waitFor(() => expect(rendering()).toContain('Generating variants'))
    await new Promise((resolve) => setTimeout(resolve, 2500))
    expect(rendering()).toContain('Generating variants')
    expect(wrapper.emitted('update:open')?.filter(([open]) => open === false)).toHaveLength(1)
    expect(toasts()).toEqual([])

    secondDone = true
    await vi.waitFor(() => expect(wrapper.emitted('update:open')?.filter(([open]) => open === false)).toHaveLength(2))
    expect(toasts()).toEqual([['success', en['mediaCrop.rendered']]])
    wrapper.unmount()
  })

  it('keeps focus on Save while it waits instead of dropping it to the page', async () => {
    const saved = photo(counts(1, 2), FOCUS)
    api.answer = (call) => Promise.resolve(call.method === 'PUT' ? saved : { items: [saved] })
    const wrapper = await mountEditor(photo(counts(3, 0)))

    q('.ui-rect-select__surface')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    )
    await nextTick()
    button(en['common.save'])?.focus()
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(rendering()).toBe('Crop saved. Generating variants (1 of 3)'))

    expect(document.activeElement).toBe(button(en['common.save']))
    expect(document.activeElement).not.toBe(document.body)
    expect(button(en['common.save'])?.getAttribute('aria-disabled')).toBe('true')
    wrapper.unmount()
  })

  it('moves focus into the editor when the save starts with focus on the page', async () => {
    const saved = photo(counts(1, 2), FOCUS)
    api.answer = (call) => Promise.resolve(call.method === 'PUT' ? saved : { items: [saved] })
    const wrapper = await mountEditor(photo(counts(3, 0)))

    q('.ui-rect-select__surface')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    )
    await nextTick()
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    expect(document.activeElement).toBe(document.body)
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(rendering()).toBe('Crop saved. Generating variants (1 of 3)'))

    expect(document.activeElement).not.toBe(document.body)
    expect(q('.media-crop')?.contains(document.activeElement)).toBe(true)
    wrapper.unmount()
  })
})
