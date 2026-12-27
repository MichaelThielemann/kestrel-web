import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import type { VueWrapper } from '@vue/test-utils'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import MediaLibrary from './MediaLibrary.vue'
import MediaPicker from './MediaPicker.vue'
import UiDialog from './ui/Dialog.vue'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'
import { leaveAndStay, tabCloseWarns } from '../utils/__fixtures__/leave-page'
import { mountOnPage } from '../utils/__fixtures__/mount-on-page'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: ['images'],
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

const upload = vi.hoisted(() => ({ deliver: null as ((value: unknown) => void) | null }))
mockNuxtImport(
  'useUploadTransport',
  () => () => () =>
    new Promise((resolve) => {
      upload.deliver = resolve
    }),
)

function picture(pending: number): MediaItem {
  return {
    id: 'f1',
    filename: 'photo.jpg',
    folder: '',
    contentType: 'image/jpeg',
    size: 10,
    path: '/media/f1/photo.jpg',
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
    variantCounts: { done: 13 - pending, pending, error: 0, failed: 0 },
    focus: null,
    framing: { focus: null, crops: {}, width: null, height: null, ratios: [] },
  }
}

const never = new Promise<MediaItem>(() => {})

describe('MediaLibrary with a newer list while variants are followed', () => {
  const server: { listed: MediaItem[]; byId: () => MediaItem | Promise<MediaItem>; lists: number; lookups: number } = {
    listed: [],
    byId: () => picture(0),
    lists: 0,
    lookups: 0,
  }
  const unregisterAll: (() => void)[] = []

  beforeEach(() => {
    Object.assign(server, { listed: [], byId: () => picture(0), lists: 0, lookups: 0 })
    upload.deliver = null
    unregisterAll.push(registerEndpoint('/api/media/folders', { method: 'GET', handler: () => [] }))
    unregisterAll.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))
    unregisterAll.push(
      registerEndpoint('/api/media', {
        method: 'GET',
        handler: async (event) => {
          if (typeof getQuery(event).ids !== 'string') {
            server.lists++
            return { items: server.listed, total: server.listed.length }
          }
          server.lookups++
          return { items: [await server.byId()], total: 1 }
        },
      }),
    )
  })

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
  })

  const closed = vi.fn()

  async function library(props: { pick?: boolean } = {}) {
    const wrapper = await mountSuspended(MediaLibrary, { props, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    return wrapper
  }

  async function reload(wrapper: VueWrapper) {
    const before = server.lists
    const other = wrapper
      .findAll('.media-toolbar__filter button')
      .find(
        (b) =>
          !['true', 'on', 'active', 'checked'].some((v) =>
            [b.attributes('aria-checked'), b.attributes('aria-pressed'), b.attributes('data-state')].includes(v),
          ) && [en['mediaToolbar.filterImages'], en['mediaToolbar.filterAll']].includes(b.text()),
      )
    await other?.trigger('click')
    await vi.waitFor(() => expect(server.lists).toBeGreaterThan(before))
    await new Promise((resolve) => setTimeout(resolve, 50))
  }

  async function startUpload(wrapper: Pick<VueWrapper, 'get'>) {
    const input = boundaryCast<HTMLInputElement>(wrapper.get('input[type="file"]').element, 'dom')
    Object.defineProperty(input, 'files', {
      value: [new File(['x'], 'photo.jpg', { type: 'image/jpeg' })],
      configurable: true,
    })
    input.dispatchEvent(new Event('change'))
    const confirm = () =>
      Array.from(document.body.querySelectorAll('.ui-dialog__content button')).find(
        (b) => b.textContent?.trim() === en['media.upload.confirmOne'],
      )
    await vi.waitFor(() => expect(confirm()).toBeTruthy())
    boundaryCast<HTMLButtonElement>(confirm(), 'dom').click()
    await vi.waitFor(() => expect(upload.deliver).not.toBeNull())
  }

  async function uploadPicture(wrapper: VueWrapper) {
    await startUpload(wrapper)
    server.listed = [picture(0)]
    upload.deliver?.(picture(13))
  }

  it('asks before the picker is closed over a running upload', async () => {
    const wrapper = await mountOnPage(MediaPicker, { open: true, 'onUpdate:open': closed })
    const inPicker = () => wrapper.findComponent(MediaLibrary)
    await vi.waitFor(() => expect(inPicker().find('input[type="file"]').exists()).toBe(true))
    await startUpload(inPicker())

    await wrapper.findComponent(UiDialog).setValue(false, 'open')

    expect((await replyToQuestion(false)).title).toBe(en['ask.pickerUpload.title'])
    expect(closed).not.toHaveBeenCalled()
    await wrapper.findComponent(UiDialog).setValue(false, 'open')
    await replyToQuestion(true)
    expect(closed).toHaveBeenCalledWith(false)
  })

  it('asks before a navigation stops a running upload, and not once it is through', async () => {
    const wrapper = await mountOnPage(MediaLibrary)
    await vi.waitFor(() => expect(server.lists).toBeGreaterThan(0))
    await startUpload(wrapper)

    expect(tabCloseWarns()).toBe(true)
    expect((await leaveAndStay(wrapper.vm.$router)).title).toBe(en['ask.upload.title'])

    upload.deliver?.(picture(0))
    await vi.waitFor(() => expect(tabCloseWarns()).toBe(false))
  })

  function countAnnouncements() {
    const seen = { times: 0, shown: false }
    const observer = new MutationObserver(() => {
      const shown = document.body.textContent?.includes('Variants ready: photo.jpg') === true
      if (shown && !seen.shown) seen.times++
      seen.shown = shown
    })
    observer.observe(document.body, { subtree: true, childList: true, characterData: true })
    onTestFinished(() => observer.disconnect())
    return seen
  }

  const panel = (wrapper: VueWrapper) => wrapper.get('.media-upload-panel').text()

  it('keeps the finished upload finished after another load of the list', async () => {
    const wrapper = await library()
    const announced = countAnnouncements()
    await uploadPicture(wrapper)
    await vi.waitFor(() => expect(panel(wrapper)).toContain('Done: 1 of 1'))
    await vi.waitFor(() => expect(announced.times).toBe(1))
    await reload(wrapper)
    await reload(wrapper)

    expect(panel(wrapper)).toContain('Done: 1 of 1')
    expect(panel(wrapper)).not.toContain('Generating variants')
    expect(announced.times).toBe(1)
  })

  it('finishes the upload the list reports as rendered before the first poll answers', async () => {
    server.byId = () => never
    const wrapper = await library()
    const announced = countAnnouncements()
    await uploadPicture(wrapper)

    await vi.waitFor(() => expect(panel(wrapper)).toContain('Done: 1 of 1'))
    await vi.waitFor(() => expect(announced.times).toBe(1))
    await reload(wrapper)
    expect(announced.times).toBe(1)
  })

  it('does not bring back the refusal of a picked file that became ready', async () => {
    server.listed = [picture(0)]
    let ready = false
    server.byId = () => (ready ? picture(0) : { ...picture(13), available: false })
    const wrapper = await library({ pick: true })
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    const use = wrapper.findAll('button').find((b) => b.text() === en['media.useSelected'])
    await use?.trigger('click')
    const refusal = en['media.pick.refused'].replace('{names}', 'photo.jpg')
    await vi.waitFor(() => expect(wrapper.text()).toContain(refusal))
    ready = true
    await vi.waitFor(() => expect(wrapper.text()).not.toContain(refusal))
    await reload(wrapper)

    expect(wrapper.text()).not.toContain(refusal)
  })

  it('ignores the answer of a poll that started before the list on screen arrived', async () => {
    server.listed = [picture(6)]
    let answer: (item: MediaItem) => void = () => {}
    server.byId = () =>
      server.lookups === 1
        ? new Promise<MediaItem>((resolve) => {
            answer = resolve
          })
        : picture(6)
    const wrapper = await library()
    await vi.waitFor(() => expect(server.lookups).toBe(1))
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
    await new Promise((resolve) => setTimeout(resolve, 100))
    await reload(wrapper)
    answer(picture(0))

    await vi.waitFor(() => expect(wrapper.get('[data-test="file-f1"]').text()).toContain('7/13'))
  })
})
