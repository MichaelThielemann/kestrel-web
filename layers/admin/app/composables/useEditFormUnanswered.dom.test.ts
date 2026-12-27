import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, readBody, setResponseStatus } from 'h3'
import { afterEach, describe, expect, it } from 'vitest'
import { computed, defineComponent, h } from 'vue'
import { useEditForm } from './useEditForm'

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => {
    const text = { type: 'text', required: false, unique: false, localized: false }
    return {
      locales: { all: ['en'], primary: 'en', prefixPrimary: false },
      collections: [
        {
          name: 'events',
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
          fields: { title: text, note: text },
          capabilities: {
            readAny: { method: 'GET', path: '/admin/events/:id' },
            update: { method: 'PATCH', path: '/events/:id' },
          },
        },
      ],
      features: [],
      capabilities: {},
    }
  }),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const unregisterAll: (() => void)[] = []
afterEach(() => unregisterAll.splice(0).forEach((unregister) => unregister()))

function backend() {
  let current: Record<string, unknown> = { id: 'e1', title: 'Fair', note: 'News', createdAt: 0, updatedAt: 1 }
  let losing: 'no' | 'applied' | 'unapplied' = 'no'
  unregisterAll.push(registerEndpoint('/api/admin/events/e1', { method: 'GET', handler: () => current }))
  unregisterAll.push(
    registerEndpoint('/api/events/e1', {
      method: 'PATCH',
      handler: async (event) => {
        const body = await readBody<Record<string, unknown>>(event)
        const lost = losing
        losing = 'no'
        if (lost === 'unapplied') {
          setResponseStatus(event, 502)
          return 'Bad gateway'
        }
        if (Number(getQuery(event).expectedUpdatedAt) !== current.updatedAt) {
          setResponseStatus(event, 409)
          return {
            error: 'stale',
            code: 'CONFLICT',
            retryable: false,
            details: { reason: 'stale', updatedAt: current.updatedAt },
          }
        }
        current = { ...current, ...body, updatedAt: Number(current.updatedAt) + 1 }
        if (lost === 'no') return current
        setResponseStatus(event, 502)
        return 'Bad gateway'
      },
    }),
  )
  return {
    loseNext: (how: 'applied' | 'unapplied' = 'applied') => {
      losing = how
    },
    colleague: (fields: Record<string, unknown>) => {
      current = { ...current, ...fields, updatedAt: Number(current.updatedAt) + 10 }
    },
    stored: () => current,
  }
}

async function open(): Promise<ReturnType<typeof useEditForm>> {
  let form: ReturnType<typeof useEditForm> | null = null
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

async function save(form: ReturnType<typeof useEditForm>, field: string, value: string) {
  form.setField(field, value)
  return form.submit()
}

describe('a save after someone else put back what an earlier save had sent', () => {
  it.each([
    ['whose answer was lost', true],
    ['that was answered', false],
  ])('keeps their value when the first save was one %s', async (_name, lost) => {
    const server = backend()
    const form = await open()
    if (lost) server.loseNext()
    expect((await save(form, 'title', 'X')).ok).toBe(!lost)
    expect((await save(form, 'title', 'Y')).ok).toBe(true)
    server.colleague({ title: 'X' })
    expect((await save(form, 'note', 'mine')).ok).toBe(true)
    expect(server.stored()).toMatchObject({ title: 'X', note: 'mine' })
  })

  it('keeps their value after the form took the stored entry again', async () => {
    const server = backend()
    const form = await open()
    server.loseNext('unapplied')
    expect((await save(form, 'title', 'X')).ok).toBe(false)
    await form.reload()
    server.colleague({ title: 'X' })
    expect((await save(form, 'note', 'mine')).ok).toBe(true)
    expect(server.stored()).toMatchObject({ title: 'X', note: 'mine' })
  })
})
