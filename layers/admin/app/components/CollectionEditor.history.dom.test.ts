import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import type { Editor } from '@tiptap/vue-3'
import type { VueWrapper } from '@vue/test-utils'
import { readBody } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { EditorExpose } from '../utils/editor-expose'
import CollectionEditor from './CollectionEditor.vue'
import RichtextToolbar from './ui/RichtextToolbar.vue'

const { schema } = vi.hoisted(() => {
  const notes: AdminSchema['collections'][number] = {
    name: 'notes',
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
    fields: {
      title: { type: 'text', required: false, unique: false, localized: false, label: 'Title' },
      body: { type: 'richtext', required: false, unique: false, localized: false, label: 'Body' },
    },
    fieldLayout: [
      { kind: 'row', fields: ['title'], tracks: [1] },
      { kind: 'row', fields: ['body'], tracks: [1] },
    ],
    capabilities: {
      readAny: { method: 'GET', path: '/admin/notes/:id' },
      update: { method: 'PATCH', path: '/notes/:id' },
    },
  }
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [notes],
    features: [],
    capabilities: {},
  }
  return { schema }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

function stored(): Document {
  return { id: 'n1', title: 'Old title', body: '<p>Stored body</p>', createdAt: 0, updatedAt: 0 }
}

function press(target: EventTarget, key: string, shiftKey = false): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, ctrlKey: true, shiftKey, bubbles: true, cancelable: true })
  target.dispatchEvent(event)
  return event
}

describe('CollectionEditor history keys', () => {
  const unregisterAll: (() => void)[] = []
  const mounted: VueWrapper[] = []

  afterEach(() => {
    mounted.splice(0).forEach((wrapper) => wrapper.unmount())
    unregisterAll.splice(0).forEach((unregister) => unregister())
    document.querySelectorAll('[data-test="open-dialog"]').forEach((el) => el.remove())
  })

  async function openEditor() {
    unregisterAll.push(registerEndpoint('/api/admin/notes/n1', { method: 'GET', handler: () => stored() }))
    const wrapper = await mountSuspended(CollectionEditor, {
      props: { collection: 'notes', id: 'n1' },
      attachTo: document.body,
    })
    mounted.push(wrapper)
    await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
    const form = () => boundaryCast<EditorExpose>(wrapper.vm, 'json')
    const rich = () => boundaryCast<Editor>(wrapper.findComponent(RichtextToolbar).props('editor'), 'host')
    const title = () => boundaryCast<HTMLInputElement>(wrapper.get('input').element, 'host')
    return { wrapper, form, rich, title }
  }

  it('runs page undo and redo for Ctrl+Z, Ctrl+Y and Shift+Ctrl+Z outside the fields of an editor without blocks', async () => {
    const { wrapper, title } = await openEditor()
    await wrapper.get('input').setValue('New title')

    const undo = press(document.body, 'z')
    await vi.waitFor(() => expect(title().value).toBe('Old title'))
    expect(undo.defaultPrevented).toBe(true)

    press(document.body, 'y')
    await vi.waitFor(() => expect(title().value).toBe('New title'))
    press(document.body, 'z')
    await vi.waitFor(() => expect(title().value).toBe('Old title'))
    press(document.body, 'z', true)
    await vi.waitFor(() => expect(title().value).toBe('New title'))
  })

  it('leaves Ctrl+Z inside a text input to the input', async () => {
    const { wrapper, title } = await openEditor()
    await wrapper.get('input').setValue('New title')

    const event = press(title(), 'z')

    expect(event.defaultPrevented).toBe(false)
    expect(title().value).toBe('New title')
  })

  it('takes back the last step from an untouched field of the same panel', async () => {
    const { form, rich, title } = await openEditor()
    rich().chain().focus('end', { scrollIntoView: false }).insertContent(' more').run()
    await vi.waitFor(() => expect(form().values.body).toBe('<p>Stored body more</p>'))

    const event = press(title(), 'z')

    await vi.waitFor(() => expect(form().values.body).toBe('<p>Stored body</p>'))
    expect(event.defaultPrevented).toBe(true)
  })

  it('runs no page undo while the record is saving', async () => {
    let release: () => void = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    unregisterAll.push(
      registerEndpoint('/api/notes/n1', {
        method: 'PATCH',
        handler: async (event) => {
          const body = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
          await held
          return { ...stored(), ...body }
        },
      }),
    )
    const { wrapper, form, title } = await openEditor()
    await wrapper.get('input').setValue('New title')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(form().saving).toBe(true))

    const event = press(document.body, 'z')

    expect(event.defaultPrevented).toBe(false)
    expect(title().value).toBe('New title')
    release()
    await vi.waitFor(() => expect(form().saving).toBe(false))
  })

  it('runs no page undo while a dialog is open', async () => {
    const { wrapper, title } = await openEditor()
    await wrapper.get('input').setValue('New title')
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    dialog.dataset.test = 'open-dialog'
    document.body.append(dialog)

    const event = press(document.body, 'z')

    expect(event.defaultPrevented).toBe(false)
    expect(title().value).toBe('New title')
  })

  it('shows the earlier rich text after a header undo, and the field has nothing left to undo', async () => {
    const { form, rich } = await openEditor()
    rich().chain().focus('end', { scrollIntoView: false }).insertContent(' more').run()
    await vi.waitFor(() => expect(form().values.body).toBe('<p>Stored body more</p>'))
    expect(form().dirty).toBe(true)

    form().undo()
    await vi.waitFor(() => expect(rich().getHTML()).toBe('<p>Stored body</p>'))
    expect(form().dirty).toBe(false)

    press(rich().view.dom, 'z')

    expect(rich().getHTML()).toBe('<p>Stored body</p>')
    expect(form().values.body).toBe('<p>Stored body</p>')
    expect(form().dirty).toBe(false)
  })

  it('keeps the loaded rich text out of the field history', async () => {
    const { form, rich } = await openEditor()
    await form().reload()
    await vi.waitFor(() => expect(form().values.body).toBe('<p>Stored body</p>'))

    press(rich().view.dom, 'z')

    expect(rich().getHTML()).toBe('<p>Stored body</p>')
    expect(form().dirty).toBe(false)
  })

  it('stops listening for the history keys once the editor is gone', async () => {
    const { wrapper, form, title } = await openEditor()
    await wrapper.get('input').setValue('New title')
    const values = form().values
    mounted.splice(mounted.indexOf(wrapper), 1)
    wrapper.unmount()

    const event = press(document.body, 'z')

    expect(event.defaultPrevented).toBe(false)
    expect(values.title).toBe('New title')
    expect(title().isConnected).toBe(false)
  })
})
