import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import type { VueWrapper } from '@vue/test-utils'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import type { ApiRoute } from '../../utils/capabilities'
import type { BusyRetry } from '../../utils/busy-retry'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { useToast } from '../../composables/useToast'
import { linesOf, messageOf } from '../../utils/display-text'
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
