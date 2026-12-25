import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h } from 'vue'
import { useEditForm } from './useEditForm'

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => {
    const text = { type: 'text', required: false, unique: false, localized: false }
    const status = { type: 'choice', required: true, unique: false, localized: false, options: { choices: [{ value: 'draft', label: 'draft' }, { value: 'published', label: 'published' }] } }
    return {
      locales: { all: ['en'], primary: 'en', prefixPrimary: false },
      collections: [{
        name: 'events', mode: 'multi', translatable: false, routed: false, published: false, hasSlug: false, seo: false,
        status: false, layoutField: false, blocks: { enabled: false }, editor: 'fields', nav: true, placement: 'rail',
        fields: { title: text, note: text, status },
        workflow: { field: 'status', live: 'published', draft: 'draft' },
        capabilities: { readAny: { method: 'GET', path: '/admin/events/:id' }, update: { method: 'PATCH', path: '/events/:id' } },
      }],
      features: [],
      capabilities: {},
    }
  }),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

type Form = ReturnType<typeof useEditForm>

const unregisterAll: (() => void)[] = []
afterEach(() => unregisterAll.splice(0).forEach((unregister) => unregister()))

function backend(status: string) {
  let current: Record<string, unknown> = { id: 'e1', title: 'Fair', note: 'News', status, createdAt: 0, updatedAt: 1 }
  let held: Promise<void> | null = null
  let release = () => {}
  const asked: string[] = []
  const answer = async (method: string) => {
    asked.push(method)
    await held
    return current
  }
  unregisterAll.push(registerEndpoint('/api/admin/events/e1', { method: 'GET', handler: () => answer('GET') }))
  unregisterAll.push(registerEndpoint('/api/events/e1', {
    method: 'PATCH',
    handler: async (event) => {
      const body = await readBody<Record<string, unknown>>(event)
      current = { ...current, ...body, updatedAt: Number(current.updatedAt) + 1 }
      return answer('PATCH')
    },
  }))
  return {
    asked,
    hold: () => {
      asked.length = 0
      held = new Promise<void>((resolve) => { release = resolve })
    },
    release: () => release(),
    store: (fields: Record<string, unknown>) => { current = { ...current, ...fields, updatedAt: Number(current.updatedAt) + 10 } },
  }
}

async function open(): Promise<Form> {
  let form: Form | null = null
  const Host = defineComponent({
    async setup() {
      form = useEditForm({ collection: 'events', id: 'e1' })
      await form.ready
      return () => h('div')
    },
  })
  const wrapper = await mountSuspended(Host)
  unregisterAll.push(() => wrapper.unmount())
  if (!form) throw new Error('form did not mount')
  return form
}

interface Route {
  name: string
  from?: string
  before?: (form: Form) => void
  read: (form: Form) => Promise<unknown>
}

const routes: Route[] = [
  { name: 'the read back after a workflow step', read: (form) => form.sync() },
  { name: 'the read back after a step taken without saving', read: (form) => form.reload() },
  { name: 'the read back after a version was restored', read: (form) => form.followReload() },
  { name: 'a look for a newer version', read: (form) => form.checkFreshness() },
  { name: 'a save', before: (form) => form.setField('note', 'saved'), read: (form) => form.submit() },
  { name: 'a publish', read: (form) => form.setStatus('published') },
  { name: 'an unpublish', from: 'published', read: (form) => form.setStatus('draft') },
]

describe('input typed while the entry is read back', () => {
  it.each(routes)('stays as unsaved through $name', async ({ from = 'draft', before, read }) => {
    const server = backend(from)
    const form = await open()
    before?.(form)
    server.store({})
    server.hold()
    const done = read(form)
    await vi.waitFor(() => expect(server.asked).toHaveLength(1))
    form.setField('title', 'typed meanwhile')
    server.release()
    await done

    expect(form.values.title).toBe('typed meanwhile')
    expect(form.dirty.value).toBe(true)
  })

  it('keeps input that was unsaved already when the read back after a step started', async () => {
    const server = backend('draft')
    const form = await open()
    form.setField('title', 'typed before')
    server.store({ status: 'published' })
    await form.sync()

    expect(form.values).toMatchObject({ title: 'typed before', status: 'published' })
    expect(form.dirty.value).toBe(true)
  })
})
