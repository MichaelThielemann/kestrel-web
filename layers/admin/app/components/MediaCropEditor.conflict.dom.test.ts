import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { ApiError } from '#kestrel-core/app/utils/api-error'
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

interface Call { path: string, method: string, body?: unknown, query?: unknown }

const { schema, api } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: {
      setMediaFraming: { method: 'PUT', path: '/media/:id/framing' },
      getMedia: { method: 'GET', path: '/media/:id' },
    },
  }
  const api = {
    calls: [] as { path: string, method: string, body?: unknown, query?: unknown }[],
    answer: (_call: { path: string, method: string, body?: unknown, query?: unknown }): Promise<unknown> => Promise.resolve([]),
  }
  return { schema, api }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport('useAdminApi', () => () => (route: { method: string, path: string }, options?: { body?: unknown, query?: unknown }) => {
  const call: Call = { path: route.path, method: route.method, body: options?.body, query: options?.query }
  api.calls.push(call)
  return api.answer(call)
})

const RATIOS = [
  { key: '3:2', sizes: ['teaser'], manual: false, fits: true, crop: null },
  { key: '1:1', sizes: ['avatar'], manual: false, fits: true, crop: null },
]

function photo(over: Partial<MediaItem['framing']> = {}): MediaItem {
  return {
    id: 'm1', filename: 'harbour.jpg', folder: '', contentType: 'image/jpeg', size: 1, path: '/media/m1/harbour.jpg', available: true,
    createdAt: 1, updatedAt: 1, provenance: { origin: 'human' }, textOrigin: { alt: null, description: null, title: null }, width: 1200, height: 800,
    alt: 'A harbour at dusk', title: null, description: null, variants: [], variantCounts: { done: 2, pending: 0, error: 0, failed: 0 },
    focus: null, framing: { focus: null, crops: {}, width: 1200, height: 800, ratios: RATIOS, ...over },
  }
}

async function mountEditor(item: MediaItem, sizes?: readonly string[]) {
  const wrapper = await mountSuspended(MediaCropEditor, {
    attachTo: document.body,
    props: { open: true, item, ...(sizes ? { sizes } : {}), 'onUpdate:open': (open: boolean) => { void wrapper.setProps({ open }) } },
  })
  await nextTick()
  return wrapper
}

const q = <T extends Element = HTMLElement>(selector: string) => document.body.querySelector<T>(selector)
const qa = (selector: string) => Array.from(document.body.querySelectorAll<HTMLElement>(selector))
const key = (el: Element | null, name: string, init: KeyboardEventInit = {}) => el?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }))
const button = (label: string) => qa('button').find((b) => b.textContent?.trim() === label)


const rect = (x: number) => ({ x, y: 0, w: 0.5, h: 0.75 })
const versionOf = (query: unknown): unknown => (typeof query === 'object' && query !== null && 'expectedUpdatedAt' in query ? query.expectedUpdatedAt : undefined)
const stale = () => new ApiError(409, 'the framing changed', 'CONFLICT', false, undefined, undefined, { reason: 'stale' })

function server(start: MediaItem) {
  const state = { item: start, gone: false }
  const store = (over: Partial<MediaItem['framing']>) => {
    state.item = { ...state.item, framing: { ...state.item.framing, ...over, updatedAt: (state.item.framing.updatedAt ?? 0) + 1 } }
  }
  api.answer = (call) => {
    if (call.method === 'GET' && call.path === '/media/m1') return state.gone ? Promise.reject(new ApiError(404, 'no item', 'NOT_FOUND')) : Promise.resolve(state.item)
    if (call.method !== 'PUT') return Promise.resolve([])
    if (state.gone) return Promise.reject(new ApiError(404, 'no item', 'NOT_FOUND'))
    if (versionOf(call.query) !== (state.item.framing.updatedAt ?? 0)) return Promise.reject(stale())
    store(boundaryCast<Partial<MediaItem['framing']>>(call.body, 'json'))
    return Promise.resolve(state.item)
  }
  return { state, store }
}

const puts = () => api.calls.filter((call) => call.method === 'PUT')
const dialogs = () => qa('[role="dialog"]')
const conflictDialog = () => dialogs().find((dialog) => dialog.querySelector('.conflict') !== null)
const conflictButton = (label: string) => [...(conflictDialog()?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find((el) => el.textContent?.trim() === label)
const labels = () => [...(conflictDialog()?.querySelectorAll('.conflict__label') ?? [])].map((el) => el.textContent?.trim())

async function setFocus() {
  const loaded = () => api.calls.some((call) => call.method === 'GET' && call.path === '/media/m1')
  await vi.waitFor(() => expect(loaded()).toBe(true))
  await nextTick()
  key(q('.ui-rect-select__surface'), 'Enter')
  await nextTick()
}

describe('MediaCropEditor and a framing changed elsewhere', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    api.calls = []
  })

  it('sends the version it loaded, also with a second save without closing', async () => {
    const { state } = server(photo({ updatedAt: 3 }))
    const wrapper = await mountEditor(photo({ updatedAt: 3 }))
    await setFocus()
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(wrapper.emitted('saved')).toHaveLength(1))
    expect(puts()[0]?.query).toEqual({ expectedUpdatedAt: 3 })
    expect(state.item.framing.updatedAt).toBe(4)
    wrapper.unmount()
  })

  it('saves a change of another place together with the stored one without a question', async () => {
    const { store } = server(photo({ updatedAt: 3 }))
    const wrapper = await mountEditor(photo({ updatedAt: 3 }))
    await setFocus()
    store({ crops: { '1:1': rect(0.2) } })
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(wrapper.emitted('saved')).toHaveLength(1))
    expect(conflictDialog()).toBeUndefined()
    expect(puts().at(-1)?.query).toEqual({ expectedUpdatedAt: 4 })
    expect(puts().at(-1)?.body).toMatchObject({ crops: { '1:1': rect(0.2) } })
    expect(puts().at(-1)?.body).not.toMatchObject({ focus: null })
    wrapper.unmount()
  })

  it('shows both versions as pictures with a text without numbers when the same place changed, and saves the chosen one', async () => {
    const { store } = server(photo({ updatedAt: 3 }))
    const wrapper = await mountEditor(photo({ updatedAt: 3 }))
    await setFocus()
    store({ focus: { x: 0, y: 0, w: 0.2, h: 0.2 } })
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(conflictDialog()).toBeDefined())
    expect(labels()).toEqual([en['mediaCrop.focusTitle']])
    expect(conflictDialog()?.textContent).toContain(en['mediaCrop.conflict.choose'])
    expect(q('[data-test="crop-rendering"]')?.textContent).toBe('')
    expect(conflictDialog()?.querySelectorAll('.media-crop-preview img')).toHaveLength(2)
    const spoken = [...(conflictDialog()?.querySelectorAll('.framing-version__text') ?? [])].map((el) => el.textContent ?? '')
    expect(spoken).toHaveLength(2)
    expect(spoken.join(' ')).not.toMatch(/\d/)
    expect(wrapper.emitted('saved')).toBeUndefined()
    conflictButton(en['editor.conflictTakeMine'])?.click()
    await nextTick()
    conflictButton(en['editor.conflictApply'])?.click()
    await vi.waitFor(() => expect(wrapper.emitted('saved')).toHaveLength(1))
    expect(puts().at(-1)?.query).toEqual({ expectedUpdatedAt: 4 })
    wrapper.unmount()
  })

  it('writes nothing when the stored version is chosen for everything', async () => {
    const { store } = server(photo({ updatedAt: 3 }))
    const wrapper = await mountEditor(photo({ updatedAt: 3 }))
    await setFocus()
    store({ focus: { x: 0, y: 0, w: 0.2, h: 0.2 } })
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(conflictDialog()).toBeDefined())
    conflictButton(en['editor.conflictTakeStored'])?.click()
    await nextTick()
    conflictButton(en['editor.conflictApply'])?.click()
    await vi.waitFor(() => expect(wrapper.emitted('saved')).toHaveLength(1))
    expect(puts()).toHaveLength(1)
    wrapper.unmount()
  })

  it('keeps what was set and says how to go on when the question is closed', async () => {
    const { store } = server(photo({ updatedAt: 3 }))
    const wrapper = await mountEditor(photo({ updatedAt: 3 }))
    await setFocus()
    store({ focus: { x: 0, y: 0, w: 0.2, h: 0.2 } })
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(conflictDialog()).toBeDefined())
    conflictButton(en['editor.conflictKeepEditing'])?.click()
    await vi.waitFor(() => expect(conflictDialog()).toBeUndefined())
    await vi.waitFor(() => expect(q('[role="dialog"]')?.textContent).toContain(en['mediaCrop.conflict.open']))
    expect(q('[role="dialog"]')?.textContent).toContain(en['mediaCrop.conflict.openFix'])
    expect(button(en['common.save'])?.hasAttribute('disabled')).toBe(false)
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(conflictDialog()).toBeDefined())
    wrapper.unmount()
  })

  it('says that a picture deleted meanwhile was not saved', async () => {
    const { state } = server(photo({ updatedAt: 3 }))
    const wrapper = await mountEditor(photo({ updatedAt: 3 }))
    await setFocus()
    state.gone = true
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(conflictDialog()?.textContent).toContain(en['mediaConflict.goneTitle']))
    conflictButton(en['common.close'])?.click()
    await vi.waitFor(() => expect(q('[role="dialog"]')?.textContent).toContain(en['mediaConflict.gone']))
    expect(wrapper.emitted('saved')).toBeUndefined()
    wrapper.unmount()
  })

  it('asks already when the framing it reads after opening differs in a place that was changed', async () => {
    let release: (item: unknown) => void = () => {}
    api.answer = (call) => (call.path === '/media/m1' ? new Promise((resolve) => { release = resolve }) : Promise.resolve([]))
    const wrapper = await mountEditor(photo({ updatedAt: 3 }))
    key(q('.ui-rect-select__surface'), 'Enter')
    await nextTick()
    release(photo({ updatedAt: 4, focus: { x: 0, y: 0, w: 0.2, h: 0.2 } }))
    await vi.waitFor(() => expect(conflictDialog()).toBeDefined())
    wrapper.unmount()
  })

  it('refuses to save where the version of the framing cannot be read', async () => {
    server(photo())
    const wrapper = await mountEditor(photo())
    await setFocus()
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(q('[role="dialog"]')?.textContent).toContain(en['mediaCrop.versionUnknown']))
    expect(puts()).toHaveLength(0)
    wrapper.unmount()
  })
})
