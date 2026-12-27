import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import { en } from '../i18n/en'
import type { EditorExpose } from '../utils/editor-expose'
import SingletonEditor from './SingletonEditor.vue'

const { schema } = vi.hoisted(() => {
  const address = (label: string) => ({
    type: 'text' as const,
    required: false,
    unique: false,
    localized: false,
    label,
  })
  const redirects: AdminSchema['collections'][number] = {
    name: 'redirects',
    mode: 'single',
    translatable: false,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: false,
    layoutField: false,
    blocks: { enabled: false },
    editor: 'fields',
    nav: true,
    placement: 'rail',
    fields: {
      moves: {
        type: 'repeater',
        required: false,
        unique: false,
        localized: false,
        label: 'Rules',
        options: { fields: { from: address('From'), to: address('To') } },
      },
    },
    fieldLayout: [{ kind: 'row', fields: ['moves'], tracks: [1] }],
    capabilities: { get: { method: 'GET', path: '/redirects' }, set: { method: 'PUT', path: '/redirects' } },
  }
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [redirects],
    features: [],
    capabilities: {},
  }
  return { schema }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  refresh: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const unregister: (() => void)[] = []
afterEach(() => {
  unregister.splice(0).forEach((off) => off())
})

it('says at the address what the save changed in it, as the field would, and only the way there above the form', async () => {
  const rows = [
    { from: '/a', to: '/b' },
    { from: 'old', to: '/new/' },
  ]
  let stored: Document = { id: 'redirects', moves: rows, createdAt: 0, updatedAt: 1 }
  unregister.push(registerEndpoint('/api/redirects', { method: 'GET', handler: () => stored }))
  unregister.push(
    registerEndpoint('/api/redirects', {
      method: 'PUT',
      handler: () => {
        stored = {
          ...stored,
          moves: [
            { from: '/c', to: '/b' },
            { from: '/old', to: '/new' },
          ],
          updatedAt: 2,
        }
        return {
          ...stored,
          _corrected: {
            corrections: [
              { path: '/moves/1/from', written: '/old', changes: ['address-form'] },
              { path: '/moves/1/to', written: '/new', changes: ['address-form'] },
            ],
            total: 2,
          },
        }
      },
    }),
  )
  const wrapper = await mountSuspended(SingletonEditor, {
    props: { collection: 'redirects', title: 'Redirects' },
    global: { stubs: { KestrelRedirectsAuto: true } },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(wrapper.findAll('.ui-repeater input[type=text]')).toHaveLength(4))
  await wrapper.findAll('.ui-repeater input[type=text]')[0]!.setValue('/c')
  await boundaryCast<{ editor: EditorExpose }>(wrapper.vm, 'json').editor.save()

  const notice = () => wrapper.find('[data-test="editor-corrected"]')
  await vi.waitFor(() => expect(notice().exists()).toBe(true))
  expect(notice().text()).toContain(en['corrections.lead'])
  expect(
    notice()
      .findAll('.ui-place-link')
      .map((link) => link.text()),
  ).toHaveLength(2)
  expect(notice().text()).not.toMatch(/Slash|Changed to the form/)
  expect(wrapper.findAll('.ui-field .ui-note-line--info').map((note) => note.text())).toEqual([
    en['corrections.slashAdded'],
    en['corrections.slashRemoved'],
  ])
})
