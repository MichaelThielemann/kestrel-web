import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, readBody, setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, defineComponent, h, type Component } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { useToast } from '#kestrel-admin/composables/useToast'
import type { EditorExpose } from '../utils/editor-expose'
import CollectionEditor from './CollectionEditor.vue'
import EditorStoredChange from './EditorStoredChange.vue'
import SingletonEditor from './SingletonEditor.vue'
import { currentQuestion } from '../composables/useConfirmQuestion'
import { useUnsavedGuard } from '../composables/useUnsavedGuard'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'
import { leaveAndStay } from '../utils/__fixtures__/leave-page'
import { mountOnPage } from '../utils/__fixtures__/mount-on-page'

const { schema } = vi.hoisted(() => {
  const titleField: SerializedField = { type: 'text', required: true, unique: false, localized: true, label: 'Title' }
  const widgets: AdminSchema['collections'][number] = {
    name: 'widgets',
    mode: 'multi',
    translatable: true,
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
    fields: { title: titleField },
    fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
    capabilities: {
      readAny: { method: 'GET', path: '/admin/widgets/:id' },
      create: { method: 'POST', path: '/widgets' },
      update: { method: 'PATCH', path: '/widgets/:id' },
    },
  }
  const updateOnly: AdminSchema['collections'][number] = {
    ...widgets,
    name: 'gadgets',
    capabilities: {
      readAny: { method: 'GET', path: '/admin/gadgets/:id' },
      update: { method: 'PATCH', path: '/gadgets/:id' },
    },
  }
  const profile: AdminSchema['collections'][number] = {
    ...widgets,
    name: 'profile',
    mode: 'single',
    translatable: false,
    fields: { title: { ...titleField, localized: false } },
    capabilities: {
      get: { method: 'GET', path: '/profile' },
      set: { method: 'PUT', path: '/profile' },
    },
  }
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [widgets, updateOnly, profile],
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

function record(over: Partial<Document> = {}): Document {
  return { id: 'w1', title: 'Old title', createdAt: 0, updatedAt: 1, _translations: { en: true }, ...over }
}

function held<T>() {
  let release: (value: T) => void = () => {}
  const promise = new Promise<T>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

function dialogText(): string {
  return document.body.querySelector('.ui-dialog__content')?.textContent ?? ''
}

function dialogButton(name: string): HTMLButtonElement {
  const found = [...document.body.querySelectorAll('.ui-dialog__content button')].find(
    (el) => el.textContent?.trim() === name,
  )
  if (!(found instanceof HTMLButtonElement)) throw new Error(`expected a dialog button named ${name}`)
  return found
}

const unregisterAll: (() => void)[] = []
afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

function deletedMeanwhile(collection: string) {
  let deleted = false
  unregisterAll.push(
    registerEndpoint(`/api/admin/${collection}/w1`, {
      method: 'GET',
      handler: (event) => {
        if (!deleted) return record()
        setResponseStatus(event, 404)
        return { error: 'not found', code: 'NOT_FOUND', retryable: false }
      },
    }),
  )
  unregisterAll.push(
    registerEndpoint(`/api/${collection}/w1`, {
      method: 'PATCH',
      handler: (event) => {
        setResponseStatus(event, 404)
        return { error: 'not found', code: 'NOT_FOUND', retryable: false }
      },
    }),
  )
  return {
    remove: () => {
      deleted = true
    },
  }
}

async function mountEditor(collection: string) {
  const wrapper = await mountSuspended(CollectionEditor, { props: { collection, id: 'w1' }, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

describe('SingletonEditor creating its deleted entry again', () => {
  async function deletedProfile(page: Component, props: Record<string, unknown>) {
    let gone = false
    const put = vi.fn()
    unregisterAll.push(
      registerEndpoint('/api/profile', {
        method: 'GET',
        handler: (event) => {
          if (!gone) return record()
          setResponseStatus(event, 404)
          return { error: 'not found', code: 'NOT_FOUND', retryable: false }
        },
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/profile', {
        method: 'PUT',
        handler: (event) => {
          if (gone && getQuery(event).expectedUpdatedAt !== '0') {
            setResponseStatus(event, 409)
            return { error: 'stale', code: 'CONFLICT', details: { reason: 'stale' }, retryable: false }
          }
          put()
          return record({ title: 'Rescued title', updatedAt: 2 })
        },
      }),
    )
    const wrapper = await mountOnPage(page, props)
    await vi.waitFor(() => expect((wrapper.get('input').element as HTMLInputElement).value).toBe('Old title'))
    gone = true

    await wrapper.get('input').setValue('Rescued title')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(dialogText()).toContain(en['editor.conflictGoneTitle']))
    dialogButton(en['editor.conflictRecreate']).click()
    return { wrapper, put }
  }

  it('asks no question about the input it writes, and asks about a later change', async () => {
    const { wrapper, put } = await deletedProfile(SingletonEditor, { collection: 'profile', title: 'Profile' })

    await vi.waitFor(() => expect(put).toHaveBeenCalledOnce())
    await vi.waitFor(() => expect(dialogText()).toBe(''))
    expect(currentQuestion()).toBeNull()

    await wrapper.get('input').setValue('Changed again')
    expect((await leaveAndStay(wrapper.vm.$router)).title).toContain('Profile')
  })

  it('asks again about other input it was told to drop, since no navigation follows', async () => {
    const other = { title: 'Stop the other upload?', text: '', confirm: 'Stop' }
    const Page = defineComponent({
      setup() {
        useUnsavedGuard(
          () => true,
          () => other,
        )
        return () => h(SingletonEditor, { collection: 'profile', title: 'Profile' })
      },
    })
    const { wrapper, put } = await deletedProfile(Page, {})

    expect(await replyToQuestion(true)).toEqual(other)
    await vi.waitFor(() => expect(put).toHaveBeenCalledOnce())
    await vi.waitFor(() => expect(dialogText()).toBe(''))

    expect(await leaveAndStay(wrapper.vm.$router)).toEqual(other)
  })
})

describe('CollectionEditor with a record deleted meanwhile', () => {
  it('keeps the dialog open until creating the record again returns, then says it was created again', async () => {
    const page = deletedMeanwhile('widgets')
    const answer = held<Document>()
    const posted = vi.fn()
    unregisterAll.push(
      registerEndpoint('/api/widgets', {
        method: 'POST',
        handler: async (event) => {
          posted(await readBody(event))
          return answer.promise
        },
      }),
    )
    const wrapper = await mountEditor('widgets')
    page.remove()

    await wrapper.get('input').setValue('Rescued title')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(dialogText()).toContain(en['editor.conflictGoneTitle']))

    dialogButton(en['editor.conflictRecreate']).click()
    await vi.waitFor(() => expect(posted).toHaveBeenCalledOnce())
    expect(dialogText()).toContain(en['editor.conflictGoneTitle'])

    answer.release(record({ id: 'w2', title: 'Rescued title' }))
    await vi.waitFor(() => expect(dialogText()).toBe(''))
    expect(useToast().items.at(-1)).toMatchObject({ type: 'success', message: en['toast.recreated'] })
    expect(boundaryCast<EditorExpose>(wrapper.vm, 'json').gone).toBe(false)
  })

  it('treats it as deleted when the stored version of the notice is asked for, not as a read to repeat', async () => {
    let changed = false
    let deleted = false
    unregisterAll.push(
      registerEndpoint('/api/admin/widgets/w1', {
        method: 'GET',
        handler: (event) => {
          if (!deleted) return record(changed ? { title: 'Theirs', updatedAt: 5 } : {})
          setResponseStatus(event, 404)
          return { error: 'not found', code: 'NOT_FOUND', retryable: false }
        },
      }),
    )
    const wrapper = await mountEditor('widgets')
    await wrapper.get('[data-field-key="title"] input').setValue('Mine')
    changed = true
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => expect(wrapper.findComponent(EditorStoredChange).exists()).toBe(true))
    deleted = true

    boundaryCast<{ $emit: (name: string) => void }>(wrapper.findComponent(EditorStoredChange).vm, 'json').$emit(
      'reload',
    )
    await replyToQuestion(true)

    await vi.waitFor(() => expect(dialogText()).toContain(en['editor.conflictGoneTitle']))
    expect(wrapper.findComponent(EditorStoredChange).exists()).toBe(false)
    expect(dialogButton(en['editor.conflictRecreate'])).toBeTruthy()
    expect(wrapper.get<HTMLInputElement>('[data-field-key="title"] input').element.value).toBe('Mine')
  })

  it('creates the record again when the form is saved after keeping on editing', async () => {
    const page = deletedMeanwhile('widgets')
    const posted = vi.fn()
    unregisterAll.push(
      registerEndpoint('/api/widgets', {
        method: 'POST',
        handler: async (event) => {
          posted(await readBody(event))
          return record({ id: 'w2', title: 'Rescued title' })
        },
      }),
    )
    const wrapper = await mountEditor('widgets')
    page.remove()

    await wrapper.get('input').setValue('Rescued title')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(dialogText()).toContain(en['editor.conflictGoneTitle']))
    dialogButton(en['editor.conflictKeepEditing']).click()
    await vi.waitFor(() => expect(dialogText()).toBe(''))
    expect(boundaryCast<EditorExpose>(wrapper.vm, 'json').gone).toBe(true)

    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(posted).toHaveBeenCalledWith(expect.objectContaining({ title: 'Rescued title' })))
  })

  it('offers no creating again and no save without the create capability', async () => {
    const page = deletedMeanwhile('gadgets')
    const wrapper = await mountEditor('gadgets')
    page.remove()

    await wrapper.get('input').setValue('Rescued title')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(dialogText()).toContain(en['editor.conflictGoneBodyNoCreate']))
    expect(dialogText()).not.toContain(en['editor.conflictRecreate'])
    expect(boundaryCast<EditorExpose>(wrapper.vm, 'json').canSave).toBe(false)
  })
})

describe('CollectionEditor with a field changed on both sides', () => {
  it('keeps the dialog open until the chosen version is saved', async () => {
    let stored = record()
    const second = held<Document>()
    let patches = 0
    unregisterAll.push(registerEndpoint('/api/admin/widgets/w1', { method: 'GET', handler: () => stored }))
    unregisterAll.push(
      registerEndpoint('/api/widgets/w1', {
        method: 'PATCH',
        handler: (event) => {
          patches++
          if (patches === 1) {
            setResponseStatus(event, 409)
            return { error: 'stale', code: 'CONFLICT', retryable: false, details: { reason: 'stale', updatedAt: 5 } }
          }
          return second.promise
        },
      }),
    )
    const wrapper = await mountEditor('widgets')
    stored = record({ title: 'Their title', updatedAt: 5 })

    await wrapper.get('input').setValue('My title')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(dialogText()).toContain(en['editor.conflictTitle']))

    dialogButton(en['editor.conflictTakeMine']).click()
    await vi.waitFor(() => expect(dialogButton(en['editor.conflictApply']).disabled).toBe(false))
    dialogButton(en['editor.conflictApply']).click()
    await vi.waitFor(() => expect(patches).toBe(2))
    expect(dialogText()).toContain(en['editor.conflictTitle'])

    second.release(record({ title: 'My title', updatedAt: 6 }))
    await vi.waitFor(() => expect(dialogText()).toBe(''))
  })
})
