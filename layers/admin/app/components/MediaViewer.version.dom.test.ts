import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import type { AdminSchema } from '#kestrel-admin/types/api'
import type { MediaViewerSave } from '../utils/media-meta'
import { mediaServer } from '../composables/__fixtures__/media-server'
import MediaViewer from './MediaViewer.vue'

const { schema, current } = vi.hoisted(() => {
  const schema: AdminSchema = { locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false }, collections: [], features: [], capabilities: {}, mediaTextOrigin: true }
  const current: { api: (route: unknown, options?: object) => Promise<unknown> } = { api: () => Promise.resolve(null) }
  return { schema, current }
})

mockNuxtImport('useSchema', () => () => ({ schema: computed(() => schema), error: computed(() => null), load: () => Promise.resolve('ok' as const), clear: () => {} }))
mockNuxtImport('useAdminApi', () => () => (route: unknown, options?: object) => current.api(route, options))
mockNuxtImport('useCapabilities', () => () => ({ has: (name: string) => name === 'getMedia', route: (name: string) => ({ method: name === 'getMedia' ? 'GET' : 'PATCH', path: '/media' }), verbRoute: () => ({ method: 'GET', path: '/' }), can: () => false }))

const field = (name: string) => document.body.querySelector<HTMLInputElement>(`#media-viewer-${name}`)

function type(name: string, text: string) {
  const input = field(name)
  if (!input) throw new Error(`no input ${name}`)
  input.value = text
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('the version the file dialog sends with its texts', () => {
  beforeEach(() => { document.body.innerHTML = '' })

  it('is the one the texts were read with, also after the file was replaced or changed in the list meanwhile', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' } })
    current.api = server.api
    const wrapper = await mountSuspended(MediaViewer, { props: { open: true, file: server.item(), canSave: true, canDelete: false }, attachTo: document.body })
    type('alt', 'Hafen bei Nacht')
    server.elsewhere({ alt: 'Hafen im Winter' })
    await wrapper.setProps({ file: server.item() })
    expect(field('alt')?.value).toBe('Hafen bei Nacht')

    document.body.querySelector<HTMLButtonElement>('.ui-dialog__footer .ui-button:last-child')?.click()
    await nextTick()
    const [sent] = wrapper.emitted<[MediaViewerSave]>('save')?.at(-1) ?? []
    expect(sent?.meta).toMatchObject({ locale: 'de', fields: { alt: 'Hafen bei Nacht' }, base: { alt: 'Hafen', updatedAt: 1 } })
    wrapper.unmount()
  })

  it('is the one of the language read last', async () => {
    const server = mediaServer({ de: { alt: 'Hafen' }, en: { alt: 'Harbour' } })
    current.api = server.api
    const wrapper = await mountSuspended(MediaViewer, { props: { open: true, file: server.item(), canSave: true, canDelete: false }, attachTo: document.body })
    server.elsewhere({ folder: 'reise' })
    ;[...document.body.querySelectorAll<HTMLButtonElement>('.media-viewer__meta-head button')].find((button) => button.textContent?.trim() === 'EN')?.click()
    await vi.waitFor(() => expect(field('alt')?.value).toBe('Harbour'))
    type('alt', 'Harbour at night')
    await nextTick()
    document.body.querySelector<HTMLButtonElement>('.ui-dialog__footer .ui-button:last-child')?.click()
    await nextTick()
    const [sent] = wrapper.emitted<[MediaViewerSave]>('save')?.at(-1) ?? []
    expect(sent?.meta).toMatchObject({ locale: 'en', fields: { alt: 'Harbour at night' }, base: { alt: 'Harbour', updatedAt: 2 } })
    wrapper.unmount()
  })
})
