import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import MediaLibrary from './MediaLibrary.vue'
import { useSchema } from '#kestrel-admin/composables/useSchema'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    listMediaFolders: { method: 'GET', path: '/media/folders' },
    listMedia: { method: 'GET', path: '/media' },
    uploadMedia: { method: 'POST', path: '/media' },
  },
}
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

function item(id: string, filename: string, contentType: string): MediaItem {
  return {
    id,
    filename,
    folder: '',
    contentType,
    size: 10,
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

const image = item('img1', 'photo.jpg', 'image/jpeg')
const mp4 = item('vid1', 'clip.mp4', 'video/mp4')
const mov = item('vid2', 'take.mov', 'video/quicktime')

describe('MediaLibrary picking for a field that accepts some media types', () => {
  const unregisterAll: (() => void)[] = []
  const types: unknown[] = []

  beforeEach(async () => {
    types.length = 0
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/media/folders', { method: 'GET', handler: () => [] }))
    unregisterAll.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))
    unregisterAll.push(
      registerEndpoint('/api/media', {
        method: 'GET',
        handler: (event) => {
          const type = getQuery(event).type
          types.push(type)
          const items = [image, mp4, mov].filter(
            (i) => typeof type !== 'string' || i.contentType.startsWith(`${type}/`),
          )
          return { items, total: items.length }
        },
      }),
    )
    await useSchema().load()
  })

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
  })

  async function mountPicker(accept: string[] | 'image' | 'any', multiple = false) {
    const wrapper = await mountSuspended(MediaLibrary, {
      props: { pick: true, multiple, accept },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    return wrapper
  }

  it('starts on the videos filter and still offers every other filter', async () => {
    const wrapper = await mountPicker(['video/*'])
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-vid1"]').exists()).toBe(true))
    expect(types[0]).toBe('video')
    const filters = wrapper.findAll('.media-toolbar__filter button')
    expect(filters.map((b) => b.text())).toEqual([
      en['mediaToolbar.filterAll'],
      en['mediaToolbar.filterImages'],
      en['mediaToolbar.filterVideos'],
      en['mediaToolbar.filterOther'],
    ])
    expect(filters.find((b) => b.text() === en['mediaToolbar.filterVideos'])?.attributes('aria-pressed')).toBe('true')
  })

  it('starts on all files when the accepted types span several filters', async () => {
    const wrapper = await mountPicker(['image/png', 'video/mp4'])
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-img1"]').exists()).toBe(true))
    expect(types[0]).toBeUndefined()
  })

  it('greys out a file of another type, says why in its name and does not pick it', async () => {
    const wrapper = await mountPicker(['video/*'])
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-vid1"]').exists()).toBe(true))
    await wrapper
      .findAll('.media-toolbar__filter button')
      .find((b) => b.text() === en['mediaToolbar.filterAll'])
      ?.trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-img1"]').exists()).toBe(true))

    const tile = wrapper.get('[data-test="file-img1"]')
    expect(tile.attributes('aria-disabled')).toBe('true')
    expect(tile.classes()).toContain('is-blocked')
    expect(tile.text()).toContain(en['media.pick.typeRefused'].replace('{types}', en['media.accept.videos']))
    await tile.trigger('click')
    expect(tile.attributes('aria-pressed')).toBe('false')

    const video = wrapper.get('[data-test="file-vid1"]')
    expect(video.attributes('aria-disabled')).toBeUndefined()
    await video.trigger('click')
    expect(video.attributes('aria-pressed')).toBe('true')
  })

  it('names exact types by their short label and greys out another subtype', async () => {
    const wrapper = await mountPicker(['video/mp4', 'video/webm'], true)
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-vid2"]').exists()).toBe(true))
    const tile = wrapper.get('[data-test="file-vid2"]')
    expect(tile.attributes('aria-disabled')).toBe('true')
    expect(tile.text()).toContain(en['media.pick.typeRefused'].replace('{types}', 'MP4, WEBM'))
    expect(wrapper.get('[data-test="file-vid1"]').attributes('aria-disabled')).toBeUndefined()
  })

  it('greys out nothing for a field that accepts any file', async () => {
    const wrapper = await mountPicker('any')
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-img1"]').exists()).toBe(true))
    expect(wrapper.findAll('[aria-disabled="true"]')).toHaveLength(0)
    expect(wrapper.get('input[type="file"]').attributes('accept')).toBeUndefined()
  })

  it('offers only matching files for upload and names each other file it leaves out', async () => {
    const wrapper = await mountPicker(['video/*'])
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-vid1"]').exists()).toBe(true))
    const input = boundaryCast<HTMLInputElement>(wrapper.get('input[type="file"]').element, 'dom')
    expect(input.getAttribute('accept')).toBe('video/*')

    const files = [
      new File(['x'], 'photo.jpg', { type: 'image/jpeg' }),
      new File(['x'], 'clip.webm', { type: 'video/webm' }),
      new File(['x'], 'notes', { type: '' }),
    ]
    Object.defineProperty(input, 'files', { value: files, configurable: true })
    input.dispatchEvent(new Event('change'))

    await vi.waitFor(() => expect(wrapper.find('[data-test="media-upload-refused"]').exists()).toBe(true))
    expect(wrapper.get('[data-test="media-upload-refused"]').text()).toBe(
      en['media.pick.uploadRefused']
        .replace('{types}', en['media.accept.videos'])
        .replace('{names}', 'photo.jpg, notes'),
    )
    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-dialog__content')?.textContent).toContain(
        en['media.upload.descOne'].split('{folder}')[0],
      ),
    )
  })

  it('opens no upload when every chosen file is of another type', async () => {
    const wrapper = await mountPicker('image')
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-img1"]').exists()).toBe(true))
    const input = boundaryCast<HTMLInputElement>(wrapper.get('input[type="file"]').element, 'dom')
    Object.defineProperty(input, 'files', {
      value: [new File(['x'], 'clip.mp4', { type: 'video/mp4' })],
      configurable: true,
    })
    input.dispatchEvent(new Event('change'))

    await vi.waitFor(() => expect(wrapper.find('[data-test="media-upload-refused"]').exists()).toBe(true))
    expect(wrapper.get('[data-test="media-upload-refused"]').text()).toContain('clip.mp4')
    expect(document.body.querySelector('.ui-dialog__content')).toBeNull()
  })

  function chooseFiles(wrapper: Awaited<ReturnType<typeof mountPicker>>, files: File[]) {
    const input = boundaryCast<HTMLInputElement>(wrapper.get('input[type="file"]').element, 'dom')
    Object.defineProperty(input, 'files', { value: files, configurable: true })
    input.dispatchEvent(new Event('change'))
  }

  const refusalAlert = () => document.body.querySelector('.media-upload-refused')

  it('refuses a PDF in an image picker and uploads the images of the same choice', async () => {
    const wrapper = await mountPicker('image')
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-img1"]').exists()).toBe(true))
    chooseFiles(wrapper, [
      new File(['x'], 'photo.png', { type: 'image/png' }),
      new File(['x'], 'brochure.pdf', { type: 'application/pdf' }),
    ])

    await vi.waitFor(() => expect(wrapper.find('[data-test="media-upload-refused"]').exists()).toBe(true))
    expect(wrapper.get('[data-test="media-upload-refused"]').text()).toBe(
      en['media.pick.uploadRefused'].replace('{types}', en['media.accept.images']).replace('{names}', 'brochure.pdf'),
    )
    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-dialog__content')?.textContent).toContain('photo.png'),
    )
    expect(refusalAlert()?.getAttribute('role')).toBe('note')
  })

  it('repeats the refused files inside the upload dialog, quietly, above the file list', async () => {
    const wrapper = await mountPicker('image')
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-img1"]').exists()).toBe(true))
    chooseFiles(wrapper, [
      new File(['x'], 'photo.png', { type: 'image/png' }),
      new File(['x'], 'brochure.pdf', { type: 'application/pdf' }),
    ])

    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-dialog__content .media-upload-refused')).not.toBeNull(),
    )
    const inDialog = document.body.querySelector('.ui-dialog__content .media-upload-refused')
    expect(inDialog?.getAttribute('role')).toBe('note')
    expect(inDialog?.querySelector('[data-test="media-upload-refused-dismiss"]')).toBeNull()
    expect(Array.from(inDialog?.querySelectorAll('bdi') ?? []).map((n) => n.textContent)).toEqual(['brochure.pdf'])
    expect(inDialog?.textContent).toBe(
      en['media.pick.uploadRefused'].replace('{types}', en['media.accept.images']).replace('{names}', 'brochure.pdf'),
    )
    const list = document.body.querySelector('.media-upload__list')
    if (!inDialog || !list) throw new Error('expected the refusal and the file list')
    expect(inDialog.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('returns the focus to the upload button when the upload dialog closes', async () => {
    const wrapper = await mountPicker('image')
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-img1"]').exists()).toBe(true))
    const button = wrapper.findAll('button').find((b) => b.text() === en['mediaToolbar.upload'])
    if (!button) throw new Error('expected the upload button')
    button.element.focus()
    chooseFiles(wrapper, [new File(['x'], 'photo.png', { type: 'image/png' })])
    await vi.waitFor(() => expect(document.body.querySelector('.ui-dialog__content')).not.toBeNull())

    const cancel = Array.from(document.body.querySelectorAll<HTMLButtonElement>('.ui-dialog__footer button')).find(
      (b) => b.textContent?.trim() === en['common.cancel'],
    )
    cancel?.click()
    await vi.waitFor(() => expect(document.body.querySelector('.ui-dialog__content')).toBeNull())
    expect(document.activeElement).toBe(button.element)
  })

  it('renders each refused name as its own isolated element', async () => {
    const wrapper = await mountPicker(['video/*'])
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-vid1"]').exists()).toBe(true))
    chooseFiles(wrapper, [
      new File(['x'], 'one two.pdf', { type: 'application/pdf' }),
      new File(['x'], 'three.pdf', { type: 'application/pdf' }),
    ])
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-upload-refused"]').exists()).toBe(true))
    expect(wrapper.findAll('[data-test="media-upload-refused"] bdi').map((n) => n.text())).toEqual([
      'one two.pdf',
      'three.pdf',
    ])
  })

  it('announces a refusal that opens no upload, and clears it on a filter change', async () => {
    const wrapper = await mountPicker(['video/*'])
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-vid1"]').exists()).toBe(true))
    chooseFiles(wrapper, [new File(['x'], 'brochure.pdf', { type: 'application/pdf' })])
    await vi.waitFor(() => expect(refusalAlert()?.getAttribute('role')).toBe('alert'))

    await wrapper
      .findAll('.media-toolbar__filter button')
      .find((b) => b.text() === en['mediaToolbar.filterAll'])
      ?.trigger('click')
    await vi.waitFor(() => expect(refusalAlert()).toBeNull())
  })

  it('closes the refusal with its dismiss button', async () => {
    const wrapper = await mountPicker(['video/*'])
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-vid1"]').exists()).toBe(true))
    chooseFiles(wrapper, [new File(['x'], 'brochure.pdf', { type: 'application/pdf' })])
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-upload-refused-dismiss"]').exists()).toBe(true))
    expect(wrapper.get('[data-test="media-upload-refused-dismiss"]').attributes('aria-label')).toBe(en['toast.dismiss'])
    await wrapper.get('[data-test="media-upload-refused-dismiss"]').trigger('click')
    await vi.waitFor(() => expect(refusalAlert()).toBeNull())
  })

  it('names the first five refused files and counts the rest', async () => {
    const wrapper = await mountPicker(['video/*'])
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-vid1"]').exists()).toBe(true))
    chooseFiles(
      wrapper,
      Array.from({ length: 22 }, (_, i) => new File(['x'], `scan-${i + 1}.pdf`, { type: 'application/pdf' })),
    )
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-upload-refused"]').exists()).toBe(true))
    const names = `scan-1.pdf, scan-2.pdf, scan-3.pdf, scan-4.pdf, scan-5.pdf ${en['media.pick.uploadRefusedMore'].replace('{count}', '17')}`
    expect(wrapper.get('[data-test="media-upload-refused"]').text()).toBe(
      en['media.pick.uploadRefused'].replace('{types}', en['media.accept.videos']).replace('{names}', names),
    )
  })

  it('keeps a held file of another type selected, lets it be removed and then not picked again', async () => {
    const wrapper = await mountSuspended(MediaLibrary, {
      props: { pick: true, multiple: true, accept: ['video/*'], initialSelected: ['img1'] },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-vid1"]').exists()).toBe(true))
    await wrapper
      .findAll('.media-toolbar__filter button')
      .find((b) => b.text() === en['mediaToolbar.filterAll'])
      ?.trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-img1"]').exists()).toBe(true))

    const held = wrapper.get('[data-test="file-img1"]')
    expect(held.attributes('aria-pressed')).toBe('true')
    expect(held.attributes('aria-disabled')).toBeUndefined()
    await held.trigger('click')
    expect(held.attributes('aria-pressed')).toBe('false')
    expect(held.attributes('aria-disabled')).toBe('true')
    await held.trigger('click')
    expect(held.attributes('aria-pressed')).toBe('false')
  })

  it('takes every file in the library outside a picker', async () => {
    const wrapper = await mountSuspended(MediaLibrary, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-img1"]').exists()).toBe(true))
    expect(wrapper.get('input[type="file"]').attributes('accept')).toBeUndefined()
    expect(wrapper.findAll('[aria-disabled="true"]')).toHaveLength(0)
  })
})
