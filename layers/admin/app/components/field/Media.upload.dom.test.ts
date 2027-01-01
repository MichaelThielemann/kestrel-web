import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, defineComponent } from 'vue'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import type { ApiRoute } from '../../utils/capabilities'
import type { BusyRetry } from '../../utils/busy-retry'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { useToast } from '../../composables/useToast'
import { linesOf, messageOf } from '../../utils/display-text'
import { getQuery } from 'h3'
import FieldMedia from './Media.vue'
import { leaveAndStay, tabCloseWarns } from '../../utils/__fixtures__/leave-page'
import { mountOnPage } from '../../utils/__fixtures__/mount-on-page'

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

const { schema, uploads } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: {
      listMedia: { method: 'GET', path: '/media' },
      listMediaFolders: { method: 'GET', path: '/media/folders' },
      uploadMedia: { method: 'POST', path: '/media' },
    },
  }
  const uploads: {
    sent: string[]
    resolve: ((item: unknown) => void) | null
    reject: ((error: unknown) => void) | null
    busy: ((retry: BusyRetry) => void) | null
  } = { sent: [], resolve: null, reject: null, busy: null }
  return { schema, uploads }
})
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))
mockNuxtImport(
  'useUploadTransport',
  () =>
    () =>
    (_route: ApiRoute, body: FormData, options?: { signal?: AbortSignal; onBusy?: (retry: BusyRetry) => void }) => {
      const file = body.get('file')
      uploads.sent.push(file instanceof File ? file.name : '')
      uploads.busy = options?.onBusy ?? null
      return new Promise((resolve, reject) => {
        uploads.resolve = resolve
        uploads.reject = reject
        options?.signal?.addEventListener('abort', () => reject(new ApiError(0, 'Upload aborted', 'ABORTED', false)))
      })
    },
)

const stored = (id: string, filename: string): MediaItem => ({
  id,
  filename,
  folder: '',
  contentType: 'image/png',
  size: 10,
  path: `/media/${id}/${filename}`,
  available: true,
  createdAt: 1,
  updatedAt: 1,
  provenance: { origin: 'human' },
  textOrigin: { alt: null, description: null, title: null },
  width: 10,
  height: 10,
  alt: null,
  title: null,
  description: null,
  variants: [],
  variantCounts: { done: 0, pending: 1, error: 0, failed: 0 },
  focus: null,
  framing: { focus: null, crops: {}, width: 10, height: 10, ratios: [] },
})

const single: FieldDef = { type: 'media', label: 'Image', options: { multiple: false, accept: 'image' } }
const many: FieldDef = { type: 'media', label: 'Gallery', options: { multiple: true, accept: 'any' } }
const unregister: (() => void)[] = []

beforeEach(() => {
  stubMatchMedia()
  uploads.sent = []
  uploads.resolve = null
  uploads.reject = null
  uploads.busy = null
  unregister.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))
})
afterEach(() => {
  unregister.splice(0).forEach((u) => u())
  document.body.innerHTML = ''
})

const png = (name: string) => new File(['x'], name, { type: 'image/png' })
const dialog = () => document.body.querySelector('[role="dialog"]')
const confirmButton = (label: string = en['media.upload.confirmOne']) =>
  Array.from(document.body.querySelectorAll('[role="dialog"] button')).find((b) => b.textContent?.trim() === label)
const gallery = (max: number): FieldDef => ({
  type: 'media',
  label: 'Gallery',
  options: { multiple: true, accept: 'any', max },
})

async function drop(wrapper: VueWrapper, files: File[]) {
  await wrapper.get('[data-test="media-dropzone"]').trigger('drop', { dataTransfer: { types: ['Files'], files } })
}

describe('field/Media direct upload', () => {
  it('confirms a dropped file in the upload dialog, uploads it and stores it in the field', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: single, name: 'Image', locale: 'en', modelValue: null },
      attachTo: document.body,
    })
    await drop(wrapper, [png('hero.png')])
    await vi.waitFor(() => expect(dialog()?.textContent).toContain('hero.png'))

    confirmButton()?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.waitFor(() => expect(uploads.sent).toEqual(['hero.png']))
    await vi.waitFor(() => expect(wrapper.find('.media-upload-row').exists()).toBe(true))

    uploads.resolve?.(stored('n1', 'hero.png'))
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')).toEqual([['n1']]))
    wrapper.unmount()
  })

  it('appends the uploaded files to those a field with several files holds', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: many, name: 'Gallery', locale: 'en', modelValue: [] },
      attachTo: document.body,
    })
    await drop(wrapper, [png('one.png')])
    await vi.waitFor(() => expect(dialog()).toBeTruthy())
    confirmButton()?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.waitFor(() => expect(uploads.resolve).not.toBeNull())
    uploads.resolve?.(stored('n1', 'one.png'))
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')).toEqual([[['n1']]]))
    wrapper.unmount()
  })

  it.each([
    [
      'says that the name of an uploaded file was shortened, in the words of the upload bar',
      { path: '/files/0/filename', changes: ['address-form', 'shortened'] },
      [[en['corrections.uploadLead'], `File name “фото-a.png”: ${en['corrections.shortenedWide']}`]],
    ],
    [
      'says what cleaning took out of an uploaded file',
      {
        path: '/files/0',
        changes: ['disallowed-markup'],
        markup: { removed: [{ element: 'script', count: 1 }], total: 1 },
      },
      [[en['corrections.uploadLead'], 'File “фото-a.png”: Disallowed code removed: <script>.']],
    ],
    [
      'says nothing about a name that only changed its form',
      { path: '/files/0/filename', changes: ['address-form'] },
      [],
    ],
  ])('%s', async (_case, correction, said) => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: single, name: 'Image', locale: 'en', modelValue: null },
      attachTo: document.body,
    })
    onTestFinished(() => useToast().clear())
    await drop(wrapper, [png('фото a.png')])
    await vi.waitFor(() => expect(dialog()).toBeTruthy())
    confirmButton()?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.waitFor(() => expect(uploads.resolve).not.toBeNull())
    uploads.resolve?.({
      ...stored('n1', 'фото-a.png'),
      _corrected: { corrections: [{ written: 'фото-a.png', ...correction }], total: 1 },
    })
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')).toEqual([['n1']]))
    expect(useToast().items.map(({ message }) => [messageOf(message), ...linesOf(message)])).toEqual(said)
    wrapper.unmount()
  })

  it('says so and sends nothing when the file is not of an accepted type', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: single, name: 'Image', locale: 'en', modelValue: null },
      attachTo: document.body,
    })
    await drop(wrapper, [new File(['x'], 'notes.txt', { type: 'text/plain' })])
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-intake-problem"]').exists()).toBe(true))
    expect(wrapper.get('[data-test="media-intake-problem"]').text()).toContain('Only')
    expect(wrapper.get('[data-test="media-intake-problem"]').classes()).toContain('ui-alert--warning')
    expect(dialog()).toBeNull()
    expect(uploads.sent).toEqual([])
    wrapper.unmount()
  })

  it('refuses several files for a field that takes one', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: single, name: 'Image', locale: 'en', modelValue: null },
      attachTo: document.body,
    })
    await drop(wrapper, [png('a.png'), png('b.png')])
    await vi.waitFor(() =>
      expect(wrapper.get('[data-test="media-intake-problem"]').text()).toBe(en['field.media.oneFile']),
    )
    expect(dialog()).toBeNull()
    wrapper.unmount()
  })

  it('keeps the choice made while a single file was uploading and says so', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: single, name: 'Image', locale: 'en', modelValue: null },
      attachTo: document.body,
    })
    await drop(wrapper, [png('hero.png')])
    await vi.waitFor(() => expect(dialog()).toBeTruthy())
    confirmButton()?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.waitFor(() => expect(uploads.resolve).not.toBeNull())

    await wrapper.setProps({ modelValue: 'chosen' })
    uploads.resolve?.(stored('n1', 'hero.png'))
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-upload-kept"]').exists()).toBe(true))
    expect(wrapper.get('[data-test="media-upload-kept"]').text()).toBe(en['field.media.uploadKept'])
    expect(wrapper.get('[data-test="media-upload-kept"]').classes()).toContain('ui-alert--warning')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })

  it('keeps a failed upload in the field with its retry and leaves the value alone', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: single, name: 'Image', locale: 'en', modelValue: null },
      attachTo: document.body,
    })
    await drop(wrapper, [png('hero.png')])
    await vi.waitFor(() => expect(dialog()).toBeTruthy())
    confirmButton()?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.waitFor(() => expect(uploads.reject).not.toBeNull())
    uploads.reject?.(
      Object.assign(new Error('The server is unreachable.'), {
        status: 0,
        name: 'ApiError',
        data: { error: 'The server is unreachable.', code: 'NETWORK' },
      }),
    )
    await vi.waitFor(() => expect(wrapper.find('.media-upload-row').text()).toContain('hero.png'))
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })

  it('takes a failed upload out of the field again, which then shows what it held before', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: single, name: 'Image', locale: 'en', modelValue: null },
      attachTo: document.body,
    })
    await drop(wrapper, [png('hero.png')])
    await vi.waitFor(() => expect(dialog()).toBeTruthy())
    confirmButton()?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.waitFor(() => expect(uploads.reject).not.toBeNull())
    uploads.reject?.(new ApiError(0, 'The server is unreachable.', 'NETWORK', false))
    const dismiss = () =>
      wrapper.find(`button[aria-label="${interpolate(en['media.upload.dismiss'], { name: 'hero.png' })}"]`)
    await vi.waitFor(() => expect(dismiss().exists()).toBe(true))
    await dismiss().trigger('click')

    await vi.waitFor(() => expect(wrapper.find('.media-upload-row').exists()).toBe(false))
    expect(wrapper.find('[data-test="media-dropzone"]').exists()).toBe(true)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })

  async function startUpload(field: FieldDef = single) {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field, name: 'Image', locale: 'en', modelValue: field === single ? null : [] },
      attachTo: document.body,
    })
    await drop(wrapper, [png('hero.png')])
    await vi.waitFor(() => expect(dialog()).toBeTruthy())
    confirmButton()?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.waitFor(() => expect(uploads.busy).not.toBeNull())
    await vi.waitFor(() => expect(dialog()).toBeNull())
    return wrapper
  }
  const cancelButton = () =>
    document.body.querySelector<HTMLButtonElement>(
      `button[aria-label="${interpolate(en['media.upload.cancelName'], { name: 'hero.png' })}"]`,
    )

  it('says that the server is busy and that the upload is repeated, then stores the file', async () => {
    const wrapper = await startUpload()
    uploads.busy?.({ attempt: 1, attempts: 5, waiting: true })
    await vi.waitFor(() => expect(wrapper.get('.media-upload-row').text()).toContain(en['upload.busy.status']))
    expect(wrapper.get('.media-upload-row').text()).toContain(interpolate(en['upload.busy.repeat'], { n: 1, total: 5 }))
    expect(wrapper.get('.field-media > [role="status"]').text()).toBe(en['upload.busy.notice'])

    uploads.busy?.({ attempt: 1, attempts: 5, waiting: false })
    uploads.resolve?.(stored('n1', 'hero.png'))
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')).toEqual([['n1']]))
    expect(wrapper.get('.field-media > [role="status"]').text()).toBe('')
    expect(uploads.sent).toEqual(['hero.png'])
    wrapper.unmount()
  })

  it('cancels a waiting upload, takes its row away and puts the focus on the first button of the field', async () => {
    const wrapper = await startUpload()
    uploads.busy?.({ attempt: 1, attempts: 5, waiting: true })
    await vi.waitFor(() => expect(cancelButton()).not.toBeNull())
    cancelButton()?.focus()
    cancelButton()?.click()

    await vi.waitFor(() => expect(wrapper.find('.media-upload-row').exists()).toBe(false))
    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('[data-test="media-library-open"]').element))
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })

  it('moves the focus from cancelling to retrying once every repeat was refused', async () => {
    const wrapper = await startUpload()
    uploads.busy?.({ attempt: 5, attempts: 5, waiting: true })
    await vi.waitFor(() => expect(cancelButton()).not.toBeNull())
    cancelButton()?.focus()
    uploads.reject?.(
      new ApiError(
        503,
        'request body not accepted',
        'TRANSIENT',
        true,
        'r1',
        undefined,
        { reason: 'body-budget', pot: 'files', retryAfterSeconds: 5 },
        { requestId: 'a1b2c3d4e5f6' },
      ),
    )

    await vi.waitFor(() => expect(wrapper.get('.media-upload-row').text()).toContain(en['media.upload.busyFailed']))
    expect(wrapper.get('.media-upload-row').text()).toContain(en['upload.busy.fix'])
    expect(cancelButton()).toBeNull()
    expect(wrapper.get('.media-upload-row').findAll('button').length).toBeGreaterThan(1)
    await vi.waitFor(() =>
      expect(document.activeElement?.getAttribute('aria-label')).toBe(
        interpolate(en['media.upload.retryName'], { name: 'hero.png' }),
      ),
    )
    wrapper.unmount()
  })

  it('tells screen readers which upload failed, why and what to do', async () => {
    const wrapper = await startUpload()
    uploads.busy?.({ attempt: 5, attempts: 5, waiting: true })
    uploads.reject?.(
      new ApiError(503, 'request body not accepted', 'TRANSIENT', true, 'r1', undefined, {
        reason: 'body-budget',
        pot: 'files',
        retryAfterSeconds: 5,
      }),
    )

    await vi.waitFor(() =>
      expect(wrapper.get('.field-media > [role="status"]').text()).toBe(
        `${interpolate(en['field.media.uploadFailed'], { name: 'hero.png' })} ${en['media.upload.busyFailed']} ${en['upload.busy.fix']}`,
      ),
    )
    wrapper.unmount()
  })

  it('ignores a drag that carries no files', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: single, name: 'Image', locale: 'en', modelValue: null },
      attachTo: document.body,
    })
    await wrapper
      .get('[data-test="media-dropzone"]')
      .trigger('drop', { dataTransfer: { types: ['text/plain'], files: [] } })
    expect(dialog()).toBeNull()
    expect(wrapper.find('[data-test="media-intake-problem"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('adds only the files that fit and says that the remaining file is in the library', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: gallery(1), name: 'Gallery', locale: 'en', modelValue: [] },
      attachTo: document.body,
    })
    await drop(wrapper, [png('a.png'), png('b.png')])
    await vi.waitFor(() => expect(confirmButton(interpolate(en['media.upload.confirmCount'], { n: 2 }))).toBeTruthy())
    confirmButton(interpolate(en['media.upload.confirmCount'], { n: 2 }))?.dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    )
    await vi.waitFor(() => expect(uploads.resolve).not.toBeNull())
    uploads.resolve?.(stored('n1', 'a.png'))
    await vi.waitFor(() => expect(uploads.sent).toEqual(['a.png', 'b.png']))
    uploads.resolve?.(stored('n2', 'b.png'))
    await vi.waitFor(() => expect(wrapper.emitted('update:modelValue')).toEqual([[['n1']]]))
    expect(wrapper.get('[data-test="media-upload-kept"]').text()).toBe(
      interpolate(en['field.media.uploadCapped_one'], { count: 1, total: 2, max: 1 }),
    )
    wrapper.unmount()
  })

  it('adds nothing and says so when the field filled up while the files were uploading', async () => {
    const wrapper = await mountSuspended(FieldMedia, {
      props: { field: gallery(2), name: 'Gallery', locale: 'en', modelValue: [] },
      attachTo: document.body,
    })
    await drop(wrapper, [png('hero.png')])
    await vi.waitFor(() => expect(dialog()).toBeTruthy())
    confirmButton()?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.waitFor(() => expect(uploads.resolve).not.toBeNull())
    await wrapper.setProps({ modelValue: ['x', 'y'] })
    uploads.resolve?.(stored('n1', 'hero.png'))
    await vi.waitFor(() =>
      expect(wrapper.get('[data-test="media-upload-kept"]').text()).toBe(
        interpolate(en['field.media.uploadFull'], { max: 2 }),
      ),
    )
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['x', 'y']])
    wrapper.unmount()
  })
})

describe('field/Media while a file is sent', () => {
  it('asks before a navigation stops the upload', async () => {
    const wrapper = await mountOnPage(FieldMedia, { field: single, name: 'Image', locale: 'en', modelValue: null })
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-dropzone"]').exists()).toBe(true))
    await drop(wrapper, [png('hero.png')])
    await vi.waitFor(() => expect(dialog()).toBeTruthy())
    confirmButton()?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.waitFor(() => expect(uploads.resolve).not.toBeNull())

    expect(tabCloseWarns()).toBe(true)
    expect((await leaveAndStay(wrapper.vm.$router)).title).toBe(en['ask.upload.title'])
    wrapper.unmount()
  })
})

const PickerStub = defineComponent({
  props: { open: { type: Boolean, default: false }, initialSelected: { type: Array, default: () => [] } },
  emits: ['confirm', 'update:open'],
  template: '<div />',
})

describe('field/Media picker confirmed after the field changed', () => {
  beforeEach(() => {
    unregister.push(
      registerEndpoint('/api/media', {
        method: 'GET',
        handler: () => ({
          items: ['a', 'b', 'x1', 'x2', 'n1', 'n2', 'n3'].map((id) => stored(id, `${id}.png`)),
          total: 7,
        }),
      }),
    )
  })

  async function mountField(field: FieldDef, modelValue: string | string[] | null) {
    const wrapper = await mountSuspended(FieldMedia, {
      props: {
        field,
        name: 'Image',
        locale: 'en',
        modelValue,
        'onUpdate:modelValue': (value?: string | string[] | null) => void wrapper.setProps({ modelValue: value }),
      },
      global: { stubs: { KestrelMediaPicker: PickerStub } },
      attachTo: document.body,
    })
    return wrapper
  }

  async function upload(wrapper: VueWrapper, names: string[]) {
    await drop(wrapper, names.map(png))
    const label =
      names.length === 1
        ? en['media.upload.confirmOne']
        : interpolate(en['media.upload.confirmCount'], { n: names.length })
    await vi.waitFor(() => expect(confirmButton(label)).toBeTruthy())
    confirmButton(label)?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.waitFor(() => expect(uploads.sent).toEqual([names[0]]))
    await vi.waitFor(() => expect(dialog()).toBeNull())
  }

  async function finish(names: string[]) {
    for (const [index, name] of names.entries()) {
      await vi.waitFor(() => expect(uploads.sent).toHaveLength(index + 1))
      uploads.resolve?.(stored(`n${index + 1}`, name))
    }
  }

  const openPicker = (wrapper: VueWrapper) =>
    wrapper.get('.field-media__pick, [data-test="media-library-open"]').trigger('click')
  const pick = (wrapper: VueWrapper, ids: string[]) => wrapper.findComponent(PickerStub).vm.$emit('confirm', ids)
  const value = (wrapper: VueWrapper): unknown => Reflect.get(wrapper.props(), 'modelValue')
  const notice = (wrapper: VueWrapper) => wrapper.find('[data-test="media-upload-kept"]')

  it('keeps a file uploaded while the picker was open beside the files picked', async () => {
    const wrapper = await mountField(many, [])
    await upload(wrapper, ['one.png'])
    await openPicker(wrapper)
    await finish(['one.png'])
    await vi.waitFor(() => expect(value(wrapper)).toEqual(['n1']))
    pick(wrapper, ['x1'])
    await vi.waitFor(() => expect(value(wrapper)).toEqual(['n1', 'x1']))
    wrapper.unmount()
  })

  it('removes what was deselected in the picker and keeps what arrived meanwhile', async () => {
    const wrapper = await mountField(many, ['a', 'b'])
    await openPicker(wrapper)
    await wrapper.setProps({ modelValue: ['a', 'b', 'n1'] })
    pick(wrapper, ['b', 'x1'])
    await vi.waitFor(() => expect(value(wrapper)).toEqual(['b', 'n1', 'x1']))
    wrapper.unmount()
  })

  it('does not bring back a file that left the field while the picker was open', async () => {
    const wrapper = await mountField(many, ['a', 'b'])
    await openPicker(wrapper)
    await wrapper.setProps({ modelValue: ['b'] })
    pick(wrapper, ['a', 'b', 'x1'])
    await vi.waitFor(() => expect(value(wrapper)).toEqual(['b', 'x1']))
    wrapper.unmount()
  })

  it('does not bring back a file removed while the picked files are looked up', async () => {
    const wrapper = await mountField(many, ['a', 'b'])
    await openPicker(wrapper)
    pick(wrapper, ['a', 'b', 'x1'])
    await wrapper.setProps({ modelValue: ['b'] })
    await vi.waitFor(() => expect(value(wrapper)).toEqual(['b', 'x1']))
    wrapper.unmount()
  })

  it('keeps an uploaded file over a maximum and says how many picked files fit', async () => {
    const wrapper = await mountField(gallery(2), [])
    await upload(wrapper, ['one.png'])
    await openPicker(wrapper)
    await finish(['one.png'])
    await vi.waitFor(() => expect(value(wrapper)).toEqual(['n1']))
    pick(wrapper, ['x1', 'x2'])
    await vi.waitFor(() => expect(value(wrapper)).toEqual(['n1', 'x1']))
    expect(notice(wrapper).text()).toBe(interpolate(en['field.media.pickCapped_one'], { count: 1, max: 2 }))
    wrapper.unmount()
  })

  const blocks = (wrapper: VueWrapper) =>
    notice(wrapper)
      .findAll('.ui-message-lines__message')
      .map((found) => found.text())

  it('still says after confirming that files uploaded behind the picker did not fit', async () => {
    const wrapper = await mountField(gallery(1), [])
    await upload(wrapper, ['one.png', 'two.png'])
    await openPicker(wrapper)
    await finish(['one.png', 'two.png'])
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(true))
    pick(wrapper, ['x1'])
    await vi.waitFor(() =>
      expect(blocks(wrapper)).toEqual([
        interpolate(en['field.media.uploadCapped_one'], { count: 1, total: 2 }),
        en['field.media.pickFull'],
      ]),
    )
    expect(value(wrapper)).toEqual(['n1'])
    await openPicker(wrapper)
    pick(wrapper, ['n1'])
    await vi.waitFor(() =>
      expect(notice(wrapper).text()).toBe(interpolate(en['field.media.uploadCapped_one'], { count: 1, total: 2 })),
    )
    wrapper.unmount()
  })

  it('takes the note back once the file it speaks of is picked into the field', async () => {
    const wrapper = await mountField(gallery(2), [])
    await upload(wrapper, ['one.png', 'two.png'])
    await openPicker(wrapper)
    await wrapper.setProps({ modelValue: ['a'] })
    await finish(['one.png', 'two.png'])
    await vi.waitFor(() => expect(value(wrapper)).toEqual(['a', 'n1']))
    expect(notice(wrapper).exists()).toBe(true)
    await wrapper.get('li[data-key="a"] [data-sort="remove"]').trigger('click')
    pick(wrapper, ['n2'])
    await vi.waitFor(() => expect(value(wrapper)).toEqual(['n1', 'n2']))
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(false))
    wrapper.unmount()
  })

  it('keeps the note while the file it speaks of is outside the field', async () => {
    const wrapper = await mountField(gallery(2), [])
    await upload(wrapper, ['one.png', 'two.png'])
    await wrapper.setProps({ modelValue: ['a'] })
    await finish(['one.png', 'two.png'])
    await vi.waitFor(() => expect(value(wrapper)).toEqual(['a', 'n1']))
    await openPicker(wrapper)
    pick(wrapper, ['a', 'n1'])
    await flushPromises()
    expect(notice(wrapper).text()).toBe(interpolate(en['field.media.uploadCapped_one'], { count: 1, total: 2 }))
    wrapper.unmount()
  })

  it('says that a single file uploaded behind the picker gave way to the file picked', async () => {
    const wrapper = await mountField(single, null)
    await upload(wrapper, ['hero.png'])
    await openPicker(wrapper)
    await finish(['hero.png'])
    await vi.waitFor(() => expect(value(wrapper)).toBe('n1'))
    pick(wrapper, ['x1'])
    await vi.waitFor(() => expect(value(wrapper)).toBe('x1'))
    expect(notice(wrapper).text()).toBe(en['field.media.pickReplacedUpload'])
    wrapper.unmount()
  })

  const reopenAndPick = async (wrapper: VueWrapper, ids: string[], held: unknown) => {
    await openPicker(wrapper)
    pick(wrapper, ids)
    await vi.waitFor(() => expect(value(wrapper)).toEqual(held))
  }

  it('drops the note about a shortened pick once a later pick is accepted', async () => {
    const wrapper = await mountField(gallery(2), ['a'])
    await reopenAndPick(wrapper, ['a', 'x1', 'x2'], ['a', 'x1'])
    expect(notice(wrapper).exists()).toBe(true)
    await wrapper.get('li[data-key="a"] [data-sort="remove"]').trigger('click')
    await reopenAndPick(wrapper, ['x1', 'b'], ['x1', 'b'])
    expect(notice(wrapper).exists()).toBe(false)
    wrapper.unmount()
  })

  it('drops the note about a refused pick once a later pick is accepted', async () => {
    const wrapper = await mountField(gallery(1), [])
    await openPicker(wrapper)
    await wrapper.setProps({ modelValue: ['a'] })
    pick(wrapper, ['x1'])
    await vi.waitFor(() => expect(notice(wrapper).text()).toBe(en['field.media.pickFull']))
    await wrapper.get('li[data-key="a"] [data-sort="remove"]').trigger('click')
    await reopenAndPick(wrapper, ['b'], ['b'])
    expect(notice(wrapper).exists()).toBe(false)
    wrapper.unmount()
  })

  async function gaveWay() {
    const wrapper = await mountField(single, null)
    await upload(wrapper, ['hero.png'])
    await openPicker(wrapper)
    await finish(['hero.png'])
    await vi.waitFor(() => expect(value(wrapper)).toBe('n1'))
    pick(wrapper, ['x1'])
    await vi.waitFor(() => expect(value(wrapper)).toBe('x1'))
    expect(notice(wrapper).text()).toBe(en['field.media.pickReplacedUpload'])
    return wrapper
  }

  async function keptChoice() {
    const wrapper = await mountField(single, null)
    await upload(wrapper, ['hero.png'])
    await wrapper.setProps({ modelValue: 'a' })
    await finish(['hero.png'])
    await vi.waitFor(() => expect(notice(wrapper).text()).toBe(en['field.media.uploadKept']))
    return wrapper
  }

  it('keeps the note about an upload the field left out when the next pick fails its check', async () => {
    const wrapper = await keptChoice()
    await wrapper.get('.field-media__replace').trigger('click')
    pick(wrapper, ['gone'])
    await vi.waitFor(() => expect(wrapper.text()).toContain(en['field.media.gone']))
    expect(notice(wrapper).text()).toBe(en['field.media.uploadKept'])
    wrapper.unmount()
  })

  it('keeps the note about an upload left out while the picker was open', async () => {
    const wrapper = await mountField(single, null)
    await upload(wrapper, ['hero.png'])
    await openPicker(wrapper)
    pick(wrapper, ['a'])
    await vi.waitFor(() => expect(value(wrapper)).toBe('a'))
    await wrapper.get('.field-media__replace').trigger('click')
    await finish(['hero.png'])
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(true))
    pick(wrapper, ['x1'])
    await vi.waitFor(() => expect(value(wrapper)).toBe('x1'))
    expect(notice(wrapper).text()).toBe(en['field.media.uploadKept'])
    wrapper.unmount()
  })

  it('keeps the note about an upload left out while the pick is looked up', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let held = 0
    unregister.push(
      registerEndpoint('/api/media', {
        method: 'GET',
        handler: async (event) => {
          if (String(getQuery(event).ids).includes('x1')) {
            held += 1
            await gate
          }
          return { items: ['a', 'x1'].map((id) => stored(id, `${id}.png`)), total: 2 }
        },
      }),
    )
    const wrapper = await mountField(single, null)
    await upload(wrapper, ['hero.png'])
    await wrapper.setProps({ modelValue: 'a' })
    await wrapper.get('.field-media__replace').trigger('click')
    pick(wrapper, ['x1'])
    await vi.waitFor(() => expect(held).toBe(1))
    await finish(['hero.png'])
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(true))
    release()
    await vi.waitFor(() => expect(value(wrapper)).toBe('x1'))
    expect(notice(wrapper).text()).toBe(en['field.media.uploadKept'])
    wrapper.unmount()
  })

  it('keeps saying how many files of the upload had no room after one of them is picked', async () => {
    const said = '2 files from the upload had no room; they are in the library.'
    const wrapper = await mountField(gallery(1), [])
    await upload(wrapper, ['one.png', 'two.png', 'three.png'])
    await finish(['one.png', 'two.png', 'three.png'])
    await vi.waitFor(() => expect(value(wrapper)).toEqual(['n1']))
    expect(notice(wrapper).text()).toBe(said)
    await wrapper.get('li[data-key="n1"] [data-sort="remove"]').trigger('click')
    expect(notice(wrapper).text()).toBe(said)
    await reopenAndPick(wrapper, ['n2'], ['n2'])
    expect(notice(wrapper).text()).toBe(said)
    wrapper.unmount()
  })

  it.each([
    ['the picked file gave way to', gaveWay],
    ['the field kept', keptChoice],
  ])('drops the note about the choice %s after a later pick', async (_title, arrange) => {
    const wrapper = await arrange()
    await wrapper.get('.field-media__replace').trigger('click')
    pick(wrapper, ['x2'])
    await vi.waitFor(() => expect(value(wrapper)).toBe('x2'))
    expect(notice(wrapper).exists()).toBe(false)
    wrapper.unmount()
  })

  it.each([
    ['the picked file gave way to', gaveWay],
    ['the field kept', keptChoice],
  ])('drops the note about the choice %s once the file is removed', async (_title, arrange) => {
    const wrapper = await arrange()
    await wrapper.get('.field-media__remove').trigger('click')
    await vi.waitFor(() => expect(value(wrapper)).toBeNull())
    expect(notice(wrapper).exists()).toBe(false)
    wrapper.unmount()
  })

  it('takes the note back when the uploaded file itself is picked for a single file', async () => {
    const wrapper = await mountField(single, null)
    await upload(wrapper, ['hero.png'])
    await wrapper.setProps({ modelValue: 'a' })
    await finish(['hero.png'])
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(true))
    await wrapper.get('.field-media__replace').trigger('click')
    pick(wrapper, ['n1'])
    await vi.waitFor(() => expect(value(wrapper)).toBe('n1'))
    await vi.waitFor(() => expect(notice(wrapper).exists()).toBe(false))
    wrapper.unmount()
  })

  it('takes the file picked for a single file although another arrived meanwhile', async () => {
    const wrapper = await mountField(single, 'a')
    await wrapper.get('.field-media__replace').trigger('click')
    await wrapper.setProps({ modelValue: 'b' })
    pick(wrapper, ['a'])
    await vi.waitFor(() => expect(value(wrapper)).toBe('a'))
    wrapper.unmount()
  })

  it('keeps the later pick of a single file when an earlier one is looked up after it', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let held = 0
    unregister.push(
      registerEndpoint('/api/media', {
        method: 'GET',
        handler: async (event) => {
          const ids = String(getQuery(event).ids)
          if (ids.includes('x1')) {
            held += 1
            await gate
          }
          return { items: ['a', 'x1', 'x2'].map((id) => stored(id, `${id}.png`)), total: 3 }
        },
      }),
    )
    const wrapper = await mountField(single, 'a')
    await wrapper.get('.field-media__replace').trigger('click')
    pick(wrapper, ['x1'])
    await vi.waitFor(() => expect(held).toBe(1))
    await wrapper.get('.field-media__replace').trigger('click')
    pick(wrapper, ['x2'])
    await vi.waitFor(() => expect(value(wrapper)).toBe('x2'))
    release()
    await new Promise((resolve) => setTimeout(resolve, 100))
    await flushPromises()
    expect(value(wrapper)).toBe('x2')
    wrapper.unmount()
  })
})
