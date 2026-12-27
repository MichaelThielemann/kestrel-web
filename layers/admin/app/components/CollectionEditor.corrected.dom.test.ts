import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody, type H3Event } from 'h3'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import { en } from '../i18n/en'
import type { EditorExpose } from '../utils/editor-expose'
import CollectionEditor from './CollectionEditor.vue'

const { schema } = vi.hoisted(() => {
  const text = (label: string) => ({ type: 'text' as const, required: false, unique: false, localized: false, label })
  const posts: AdminSchema['collections'][number] = {
    name: 'posts',
    mode: 'multi',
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
    fields: { title: text('Title'), lead: text('Lead') },
    fieldLayout: [
      { kind: 'row', fields: ['title'], tracks: [1] },
      { kind: 'row', fields: ['lead'], tracks: [1] },
    ],
    capabilities: {
      readAny: { method: 'GET', path: '/admin/posts/:id' },
      update: { method: 'PATCH', path: '/posts/:id' },
    },
  }
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [posts],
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

async function mountEditor() {
  let stored: Document = { id: 'p1', title: 'Old', lead: '', createdAt: 0, updatedAt: 1 }
  const sent: Record<string, unknown>[] = []
  unregister.push(registerEndpoint('/api/admin/posts/p1', { method: 'GET', handler: () => stored }))
  unregister.push(
    registerEndpoint('/api/posts/p1', {
      method: 'PATCH',
      handler: async (event: H3Event) => {
        const body = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
        sent.push(body)
        const typed = typeof body.title === 'string' ? body.title : ''
        const title = typed.replaceAll('\u0000', '')
        stored = { ...stored, ...body, title: title || 'Old', updatedAt: (stored.updatedAt ?? 0) + 1 }
        return typed === title
          ? stored
          : {
              ...stored,
              _corrected: {
                corrections: [{ path: '/title', written: title, changes: ['control-characters'], removed: ['U+0000'] }],
                total: 1,
              },
            }
      },
    }),
  )
  const wrapper = await mountSuspended(CollectionEditor, {
    props: { collection: 'posts', id: 'p1' },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  const editor = boundaryCast<EditorExpose>(wrapper.vm, 'json')
  await vi.waitFor(() => expect(wrapper.get('input[type=text]').element).toHaveProperty('value', 'Old'))
  const notice = () => wrapper.find('[data-test="editor-corrected"]')
  const save = async (title: string) => {
    await wrapper.get('input[type=text]').setValue(title)
    const before = sent.length
    await editor.save()
    await vi.waitFor(() => expect(sent.length).toBe(before + 1))
  }
  return { wrapper, editor, sent, notice, save }
}

describe('CollectionEditor after a save the server corrected', () => {
  it('says what was changed with a way to the field, shows what is stored and has nothing left to save', async () => {
    const { wrapper, editor, notice, save } = await mountEditor()
    await save('Har\u0000bour')

    await vi.waitFor(() => expect(notice().exists()).toBe(true))
    expect(notice().text()).toContain(en['corrections.lead'])
    expect(notice().text()).toContain('Title: Removed null character, which cannot be stored.')
    expect(wrapper.get('input[type=text]').element).toHaveProperty('value', 'Harbour')
    expect([editor.dirty, wrapper.html().includes('_corrected')]).toEqual([false, false])

    wrapper.findAll<HTMLInputElement>('input[type=text]')[1]!.element.focus()
    await notice().get('.ui-place-link').trigger('click')
    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('input[type=text]').element))
  })

  it('never sends the corrections back, and drops the notice with the next save or when it is dismissed', async () => {
    const { sent, notice, save } = await mountEditor()
    await save('Har\u0000bour')
    await vi.waitFor(() => expect(notice().exists()).toBe(true))
    await save('Harbour view')
    await vi.waitFor(() => expect(notice().exists()).toBe(false))
    expect(sent.map((body) => Object.keys(body).filter((key) => key !== 'expectedUpdatedAt'))).toEqual([
      ['title'],
      ['title'],
    ])

    await save('Ha\u0000rbour')
    await vi.waitFor(() => expect(notice().exists()).toBe(true))
    await notice().get('.ui-alert__dismiss, .ui-dismiss, button[aria-label]').trigger('click')
    await vi.waitFor(() => expect(notice().exists()).toBe(false))
  })
})
