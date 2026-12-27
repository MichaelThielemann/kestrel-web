import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { en } from '#kestrel-admin/i18n/en'
import { parseFraming } from '@michaelthielemann/kestrel-images-default/framing'
import { refitFraming } from '@michaelthielemann/kestrel-images-default/refit'
import { plainText } from '../utils/display-text'
import { useToast } from '#kestrel-admin/composables/useToast'
import MediaCropEditor from './MediaCropEditor.vue'
import { currentQuestion } from '../composables/useConfirmQuestion'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'
import { mountOnPage } from '../utils/__fixtures__/mount-on-page'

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
  body?: unknown
  query?: unknown
}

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
    calls: [] as { path: string; method: string; body?: unknown; query?: unknown }[],
    answer: (_call: { path: string; method: string; body?: unknown; query?: unknown }): Promise<unknown> =>
      Promise.resolve([]),
  }
  return { schema, api }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

mockNuxtImport(
  'useAdminApi',
  () => () => (route: { method: string; path: string }, options?: { body?: unknown; query?: unknown }) => {
    const call: Call = { path: route.path, method: route.method, body: options?.body, query: options?.query }
    api.calls.push(call)
    return api.answer(call)
  },
)

const RATIOS = [
  { key: '3:2', sizes: ['teaser'], manual: false, fits: true, crop: null },
  { key: '1:1', sizes: ['avatar'], manual: false, fits: true, crop: null },
]

function photo(over: Partial<MediaItem['framing']> = {}): MediaItem {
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
    variantCounts: { done: 2, pending: 0, error: 0, failed: 0 },
    focus: null,
    framing: { focus: null, crops: {}, width: 1200, height: 800, ratios: RATIOS, ...over },
  }
}

function hideFraming(): void {
  schema.mediaFields = ['id', 'alt']
  onTestFinished(() => {
    delete schema.mediaFields
  })
}

async function mountEditor(item: MediaItem, sizes?: readonly string[]) {
  const wrapper = await mountSuspended(MediaCropEditor, {
    attachTo: document.body,
    props: {
      open: true,
      item,
      ...(sizes ? { sizes } : {}),
      'onUpdate:open': (open: boolean) => {
        void wrapper.setProps({ open })
      },
    },
  })
  await nextTick()
  return wrapper
}

const q = <T extends Element = HTMLElement>(selector: string) => document.body.querySelector<T>(selector)
const qa = (selector: string) => Array.from(document.body.querySelectorAll<HTMLElement>(selector))
const key = (el: Element | null, name: string, init: KeyboardEventInit = {}) =>
  el?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }))
const tabs = () => qa('[role="tab"]')
const button = (label: string) => qa('button').find((b) => b.textContent?.trim() === label)

const rect = (x: number) => ({ x, y: 0, w: 0.5, h: 0.75 })
const toasts = () =>
  useToast()
    .items.map((item) => plainText(item.message))
    .join(' ')
const versionOf = (query: unknown): unknown =>
  typeof query === 'object' && query !== null && 'expectedUpdatedAt' in query ? query.expectedUpdatedAt : undefined
const stale = () =>
  new ApiError(409, 'the framing changed', 'CONFLICT', false, undefined, undefined, { reason: 'stale' })

function server(start: MediaItem) {
  const state: { item: MediaItem; gone: boolean; picture: { width: number; height: number } | null } = {
    item: start,
    gone: false,
    picture: null,
  }
  const store = (over: Partial<MediaItem['framing']>) => {
    state.item = {
      ...state.item,
      framing: { ...state.item.framing, ...over, updatedAt: (state.item.framing.updatedAt ?? 0) + 1 },
    }
  }
  api.answer = (call) => {
    if (call.method === 'GET' && call.path === '/media/m1')
      return state.gone ? Promise.reject(new ApiError(404, 'no item', 'NOT_FOUND')) : Promise.resolve(state.item)
    if (call.method !== 'PUT') return Promise.resolve([])
    if (state.gone) return Promise.reject(new ApiError(404, 'no item', 'NOT_FOUND'))
    const sent = parseFraming(call.body)
    if (!sent.ok) return Promise.reject(new ApiError(400, sent.error, 'VALIDATION'))
    if (versionOf(call.query) !== (state.item.framing.updatedAt ?? 0)) return Promise.reject(stale())
    const { width, height } = state.picture ?? state.item.framing
    const fitting = parseFraming(call.body, width && height ? { width, height } : undefined)
    if (!fitting.ok) return Promise.reject(new ApiError(400, fitting.error, 'VALIDATION'))
    store(boundaryCast<Partial<MediaItem['framing']>>(call.body, 'json'))
    return Promise.resolve(state.item)
  }
  const replace = (width: number, height: number, size = 2) => {
    const fitted = refitFraming(state.item.framing, width, height).framing
    const kept = state.item.framing.focus !== null || Object.keys(state.item.framing.crops).length > 0
    state.item = {
      ...state.item,
      size,
      updatedAt: state.item.updatedAt + 1,
      width,
      height,
      framing: { ...state.item.framing, width, height },
    }
    if (kept) store(fitted)
  }
  const replaceUnplanned = (width: number, height: number) => {
    state.picture = { width, height }
    state.item = { ...state.item, size: 2, updatedAt: state.item.updatedAt + 1 }
  }
  vi.stubGlobal(
    'Image',
    class {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      naturalWidth = 0
      naturalHeight = 0
      set src(_value: string) {
        const size = state.picture ?? state.item.framing
        queueMicrotask(() => {
          Object.assign(this, { naturalWidth: size.width, naturalHeight: size.height })
          this.onload?.()
        })
      }
    },
  )
  return { state, store, replace, replaceUnplanned }
}

const puts = () => api.calls.filter((call) => call.method === 'PUT')
const dialogs = () => qa('[role="dialog"]')
const conflictDialog = () => dialogs().find((dialog) => dialog.querySelector('.conflict') !== null)
const conflictButton = (label: string) =>
  [...(conflictDialog()?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
    (el) => el.textContent?.trim() === label,
  )
const labels = () =>
  [...(conflictDialog()?.querySelectorAll('.conflict__label') ?? [])].map((el) => el.textContent?.trim())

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
    const spoken = [...(conflictDialog()?.querySelectorAll('.framing-version__text') ?? [])].map(
      (el) => el.textContent ?? '',
    )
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
    api.answer = (call) =>
      call.path === '/media/m1'
        ? new Promise((resolve) => {
            release = resolve
          })
        : Promise.resolve([])
    const wrapper = await mountEditor(photo({ updatedAt: 3 }))
    key(q('.ui-rect-select__surface'), 'Enter')
    await nextTick()
    release(photo({ updatedAt: 4, focus: { x: 0, y: 0, w: 0.2, h: 0.2 } }))
    await vi.waitFor(() => expect(conflictDialog()).toBeDefined())
    wrapper.unmount()
  })

  it('says on opening that nothing can be saved where the version of the framing cannot be read, and locks the editor', async () => {
    hideFraming()
    server(photo({ updatedAt: 3 }))
    const wrapper = await mountEditor(photo({ updatedAt: 3 }))
    await vi.waitFor(() =>
      expect(q('[data-test="crop-locked"]')?.textContent).toContain(en['mediaCrop.versionUnknown']),
    )
    expect(button(en['common.save'])?.hasAttribute('disabled')).toBe(true)
    expect(q('.ui-rect-select__surface')?.getAttribute('aria-disabled')).toBe('true')
    expect(q('.media-crop__panel')?.getAttribute('role')).toBeTruthy()
    expect(q('.media-crop__panel')?.getAttribute('aria-describedby')).toBe(q('[data-test="crop-locked"]')?.id)
    expect(q('[data-test="crop-locked"]')?.id).toBeTruthy()
    expect(puts()).toHaveLength(0)
    wrapper.unmount()
  })

  const square = { x: 0, y: 0, w: 2 / 3, h: 1 }
  const own = (over: Partial<MediaItem['framing']> = {}) => photo({ updatedAt: 3, crops: { '1:1': square }, ...over })

  async function zoom() {
    const loaded = () => api.calls.some((call) => call.method === 'GET' && call.path === '/media/m1')
    await vi.waitFor(() => expect(loaded()).toBe(true))
    await nextTick()
    tabs()[2]?.click()
    await nextTick()
    q('[data-key="1:1"]')?.click()
    await nextTick()
    key(q('.ui-crop-frame__frame'), '+')
    await nextTick()
  }

  async function takeMine() {
    for (const el of [...(conflictDialog()?.querySelectorAll<HTMLButtonElement>('button') ?? [])].filter(
      (b) => b.textContent?.trim() === en['editor.conflictTakeMine'],
    ))
      el.click()
    await nextTick()
    conflictButton(en['editor.conflictApply'])?.click()
  }

  it('asks and saves a fitted crop when the picture was replaced by one with another ratio', async () => {
    const { state, replace } = server(own())
    const wrapper = await mountEditor(own())
    await zoom()
    replace(800, 1200)
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(conflictDialog()).toBeDefined())
    expect(conflictDialog()?.textContent).toContain(
      en['mediaCrop.conflict.replacedBody'].replace('{name}', 'harbour.jpg'),
    )
    await takeMine()
    await vi.waitFor(() => expect(wrapper.emitted('saved')).toHaveLength(1))
    const crop = state.item.framing.crops['1:1']!
    expect((crop.w * 800) / (crop.h * 1200)).toBeCloseTo(1, 2)
    expect(toasts()).toContain(en['mediaCrop.conflict.refitLimited_one'].replace('{keys}', '1:1'))
    wrapper.unmount()
  })

  it('saves a change of the focus alone after such a replacement', async () => {
    const { state, replace } = server(own())
    const wrapper = await mountEditor(own())
    await setFocus()
    replace(800, 1200)
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(conflictDialog()).toBeDefined())
    await takeMine()
    await vi.waitFor(() => expect(wrapper.emitted('saved')).toHaveLength(1))
    expect(state.item.framing.focus).not.toBeNull()
    wrapper.unmount()
  })

  it('reads the picture again after a refusal where nothing was stored', async () => {
    const { state, replace } = server(photo({ updatedAt: null }))
    const wrapper = await mountEditor(photo({ updatedAt: null }))
    await zoom()
    replace(800, 1200)
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(conflictDialog()).toBeDefined())
    await takeMine()
    await vi.waitFor(() => expect(wrapper.emitted('saved')).toHaveLength(1))
    expect(Object.keys(state.item.framing.crops)).toEqual(['1:1'])
    wrapper.unmount()
  })

  it('asks when the picture was replaced by another of the same dimensions', async () => {
    const { replace } = server(own())
    const wrapper = await mountEditor(own())
    await setFocus()
    replace(1200, 800)
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(conflictDialog()).toBeDefined())
    expect(wrapper.emitted('saved')).toBeUndefined()
    wrapper.unmount()
  })

  it('shows a refusal that stored nothing as a warning', async () => {
    const { store } = server(photo({ updatedAt: 3 }))
    const wrapper = await mountEditor(photo({ updatedAt: 3 }))
    await setFocus()
    store({ focus: { x: 0, y: 0, w: 0.2, h: 0.2 } })
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(conflictDialog()).toBeDefined())
    conflictButton(en['editor.conflictKeepEditing'])?.click()
    await vi.waitFor(() => expect(q('[data-test="crop-error"]')).not.toBeNull())
    expect(q('[data-test="crop-error"]')?.className).toContain('warning')
    wrapper.unmount()
  })

  it('tells two own crops of one place apart by their size in words', async () => {
    const { store } = server(own())
    const wrapper = await mountEditor(own())
    await zoom()
    store({ crops: { '1:1': { x: 0.25, y: 0.375, w: 1 / 6, h: 0.25 } } })
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(conflictDialog()).toBeDefined())
    const spoken = [...(conflictDialog()?.querySelectorAll('.framing-version__text') ?? [])].map(
      (el) => el.textContent ?? '',
    )
    expect(spoken[0]).not.toBe(spoken[1])
    expect(spoken.join(' ')).not.toMatch(/\d/)
    const captions = [...(conflictDialog()?.querySelectorAll('.framing-version__caption') ?? [])].map((el) =>
      el.textContent?.trim(),
    )
    expect(captions).toEqual([en['mediaCrop.manual'], en['mediaCrop.manual']])
    wrapper.unmount()
  })

  it('names the grant of the framing where its version cannot be read', async () => {
    hideFraming()
    server(photo({ updatedAt: 3 }))
    const wrapper = await mountEditor(photo({ updatedAt: 3 }))
    await vi.waitFor(() =>
      expect(q('[data-test="crop-locked"]')?.textContent).toContain(en['mediaCrop.versionUnknownFix']),
    )
    wrapper.unmount()
  })

  it('fits to the measured picture where nothing was stored and the file does not report the new dimensions yet', async () => {
    const { replaceUnplanned } = server(photo({ updatedAt: null }))
    const wrapper = await mountEditor(photo({ updatedAt: null }))
    await zoom()
    replaceUnplanned(800, 1200)
    button(en['common.save'])?.click()
    await vi.waitFor(() =>
      expect(conflictDialog()?.textContent).toContain(
        en['mediaCrop.conflict.refitLimited_one'].replace('{keys}', '1:1'),
      ),
    )
    expect(puts()).toHaveLength(0)
    await takeMine()
    await vi.waitFor(() => expect(wrapper.emitted('saved')).toHaveLength(1))
    expect(puts()).toHaveLength(1)
    expect(parseFraming(puts()[0]?.body, { width: 800, height: 1200 }).ok).toBe(true)
    wrapper.unmount()
  })

  it('asks about a focus set on a picture that was replaced meanwhile, also where nothing was stored', async () => {
    const { replace } = server(photo({ updatedAt: null }))
    const wrapper = await mountEditor(photo({ updatedAt: null }))
    await setFocus()
    replace(2400, 1600)
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(conflictDialog()).toBeTruthy())
    expect(puts()).toHaveLength(0)
    await takeMine()
    await vi.waitFor(() => expect(wrapper.emitted('saved')).toHaveLength(1))
    expect(puts()).toHaveLength(1)
    wrapper.unmount()
  })

  it('reports a fitted crop only once it is saved', async () => {
    const { replaceUnplanned } = server(photo({ updatedAt: null }))
    const answer = api.answer
    api.answer = (call) =>
      call.method === 'PUT' ? Promise.reject(new ApiError(500, 'broken', 'INTERNAL')) : answer(call)
    useToast().items.length = 0
    const wrapper = await mountEditor(photo({ updatedAt: null }))
    await zoom()
    replaceUnplanned(800, 1200)
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(conflictDialog()).toBeTruthy())
    await takeMine()
    await vi.waitFor(() => expect(puts()).toHaveLength(1))
    await nextTick()
    expect(toasts()).not.toContain(en['mediaCrop.conflict.refitLimited_one'].replace('{keys}', '1:1'))
    wrapper.unmount()
  })
})

describe('MediaCropEditor left around a save of a framing changed elsewhere', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    api.calls = []
  })

  async function saving() {
    const { store } = server(photo({ updatedAt: 3 }))
    const answer = api.answer
    let release: (() => void) | undefined
    api.answer = async (call) => {
      if (call.method === 'PUT')
        await new Promise<void>((resolve) => {
          release = resolve
        })
      return answer(call)
    }
    const wrapper = await mountOnPage(MediaCropEditor, { open: true, item: photo({ updatedAt: 3 }) })
    await setFocus()
    store({ focus: { x: 0, y: 0, w: 0.2, h: 0.2 } })
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(release).toBeDefined())
    return { wrapper, release: () => release?.() }
  }

  it('lets the page be left while the save is under way', async () => {
    const { wrapper, release } = await saving()

    await wrapper.vm.$router.push('/elsewhere')

    expect(currentQuestion()).toBeNull()
    expect(wrapper.vm.$router.currentRoute.value.path).toBe('/elsewhere')
    release()
  })

  it('tells after leaving that the crop was not saved, with the name of the file, when the framing was changed elsewhere', async () => {
    const { wrapper, release } = await saving()
    await wrapper.vm.$router.push('/elsewhere')

    release()

    await vi.waitFor(() => expect(toasts()).toContain(en['mediaCrop.conflict.left'].replace('{name}', 'harbour.jpg')))
    expect(toasts()).toContain(en['mediaCrop.conflict.leftFix'])
    expect(currentQuestion()).toBeNull()
  })

  it('tells after leaving that the crop could not be saved, with the name of the file, when the server fails', async () => {
    const { wrapper, release } = await saving()
    const answer = api.answer
    api.answer = (call) => answer(call).catch(() => Promise.reject(new ApiError(500, 'broken', 'INTERNAL')))
    await wrapper.vm.$router.push('/elsewhere')

    release()

    await vi.waitFor(() => expect(toasts()).toContain('harbour.jpg'))
    expect(toasts()).toContain(en['mediaCrop.conflict.leftFix'])
  })

  it('keeps the next step of the input and then whom to ask, when the write after leaving fails on the server', async () => {
    server(photo({ updatedAt: 3 }))
    const answer = api.answer
    let release: (() => void) | undefined
    api.answer = async (call) => {
      if (call.method !== 'PUT') return answer(call)
      await new Promise<void>((resolve) => {
        release = resolve
      })
      throw new ApiError(500, 'broken', 'INTERNAL')
    }
    const wrapper = await mountOnPage(MediaCropEditor, { open: true, item: photo({ updatedAt: 3 }) })
    await setFocus()
    button(en['common.save'])?.click()
    await vi.waitFor(() => expect(release).toBeDefined())
    await wrapper.vm.$router.push('/elsewhere')

    release?.()

    await vi.waitFor(() =>
      expect(toasts()).toContain(`${en['mediaCrop.conflict.leftFix']} ${en['reason.details.editor']}`),
    )
    expect(toasts()).toContain(en['reason.serverError'])
  })

  it('asks about leaving while the comparison is open, without showing both, and shows it again after staying', async () => {
    const { wrapper, release } = await saving()
    release()
    await vi.waitFor(() => expect(conflictDialog()).toBeDefined())

    const moved = wrapper.vm.$router.push('/elsewhere')
    await vi.waitFor(() => expect(currentQuestion()).not.toBeNull())
    await vi.waitFor(() => expect(conflictDialog()).toBeUndefined())
    await replyToQuestion(false)
    await moved

    await vi.waitFor(() => expect(conflictDialog()).toBeDefined())
  })
})
