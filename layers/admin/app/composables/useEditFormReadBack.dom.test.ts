import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, readBody, setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h } from 'vue'
import { useEditForm } from './useEditForm'

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => {
    const text = { type: 'text', required: false, unique: false, localized: false }
    const status = {
      type: 'choice',
      required: true,
      unique: false,
      localized: false,
      options: {
        choices: [
          { value: 'draft', label: 'draft' },
          { value: 'published', label: 'published' },
        ],
      },
    }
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
          blocks: { enabled: true },
          editor: 'blocks',
          nav: true,
          placement: 'rail',
          fields: {
            title: text,
            note: text,
            status,
            body: { type: 'blocks', required: false, unique: false, localized: false },
          },
          workflow: { field: 'status', live: 'published', draft: 'draft' },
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

type Form = ReturnType<typeof useEditForm>

const unregisterAll: (() => void)[] = []
afterEach(() => unregisterAll.splice(0).forEach((unregister) => unregister()))

const tree = (a: string, b: string) => [
  { id: 'a', type: 'prose', props: { body: a } },
  { id: 'b', type: 'prose', props: { body: b } },
]

function backend(status: string, body: unknown[] = tree('one', 'two')) {
  let current: Record<string, unknown> = {
    id: 'e1',
    title: 'Fair',
    note: 'News',
    status,
    body,
    createdAt: 0,
    updatedAt: 1,
  }
  let holding = false
  const waiting: (() => void)[] = []
  const asked: string[] = []
  const answer = async (method: string) => {
    asked.push(method)
    const snapshot = current
    if (holding)
      await new Promise<void>((resolve) => {
        waiting.push(resolve)
      })
    return snapshot
  }
  unregisterAll.push(registerEndpoint('/api/admin/events/e1', { method: 'GET', handler: () => answer('GET') }))
  unregisterAll.push(
    registerEndpoint('/api/events/e1', {
      method: 'PATCH',
      handler: async (event) => {
        const body = await readBody<Record<string, unknown>>(event)
        if (Number(getQuery(event).expectedUpdatedAt) !== current.updatedAt) {
          setResponseStatus(event, 409)
          return {
            error: 'stale',
            code: 'CONFLICT',
            retryable: false,
            details: { reason: 'stale', updatedAt: current.updatedAt },
          }
        }
        const { locale: _locale, ...fields } = body
        current = { ...current, ...fields, updatedAt: Number(current.updatedAt) + 1 }
        return answer('PATCH')
      },
    }),
  )
  return {
    asked,
    hold: () => {
      asked.length = 0
      holding = true
    },
    pass: () => {
      holding = false
    },
    stored: () => current,
    release: (at?: number) => {
      if (at === undefined) {
        holding = false
        waiting.splice(0).forEach((resolve) => resolve())
      } else waiting.splice(at, 1)[0]?.()
    },
    store: (fields: Record<string, unknown>) => {
      current = { ...current, ...fields, updatedAt: Number(current.updatedAt) + 10 }
    },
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
    const server = backend(from, [])
    const form = await open()
    before?.(form)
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

const discarding: Route[] = [
  { name: 'loading the stored version', read: (form) => form.reload() },
  { name: 'the read back after a restore', read: (form) => form.followReload() },
]

async function during(
  server: ReturnType<typeof backend>,
  form: Form,
  read: (form: Form) => Promise<unknown>,
  type: () => void,
) {
  server.hold()
  const done = read(form)
  await vi.waitFor(() => expect(server.asked).toHaveLength(1))
  type()
  server.release()
  await done
}

describe('blocks typed into while the entry is read back', () => {
  it.each([...discarding, routes[0]!])("keeps the other person's block through $name", async ({ read }) => {
    const server = backend('draft')
    const form = await open()
    server.store({ body: tree('one', 'theirs') })
    await during(server, form, read, () => form.setField('body', tree('mine', 'two')))

    expect(form.values.body).toEqual(tree('mine', 'theirs'))
    expect(form.conflict.value).toBeNull()
  })

  it.each([...discarding, routes[0]!])('asks about a block both changed through $name', async ({ read }) => {
    const server = backend('draft')
    const form = await open()
    server.store({ body: tree('theirs', 'two') })
    await during(server, form, read, () => form.setField('body', tree('mine', 'two')))

    expect(form.conflict.value?.kind).toBe('overlap')
    expect(form.values.body).toEqual(tree('mine', 'two'))
  })

  it.each(discarding)('does not bring a discarded block edit back through $name', async ({ read }) => {
    const server = backend('draft')
    const form = await open()
    form.setField('body', tree('one', 'discarded'))
    server.store({})
    await during(server, form, read, () => form.setField('body', tree('mine', 'discarded')))

    expect(form.values.body).toEqual(tree('mine', 'two'))
  })

  it.each(discarding)(
    'does not save a discarded block edit after the question of $name was closed',
    async ({ read }) => {
      const server = backend('draft')
      const form = await open()
      form.setField('body', tree('one', 'discarded'))
      server.store({ body: tree('theirs', 'two') })
      await during(server, form, read, () => form.setField('body', tree('mine', 'discarded')))
      form.dismissConflict()
      form.setField('body', tree('theirs', 'discarded'))
      await form.submit()

      expect(server.stored().body).toEqual(tree('theirs', 'two'))
    },
  )
})

describe('reads that overlap a save or each other', () => {
  it('keeps what an upload wrote during a save although the entry was read back meanwhile', async () => {
    const server = backend('draft')
    const form = await open()
    form.setField('title', 'saved')
    server.hold()
    const saved = form.submit()
    await vi.waitFor(() => expect(server.asked).toEqual(['PATCH']))
    server.pass()
    await form.sync()
    form.setField('note', 'uploaded')
    server.release()
    await saved

    expect(form.values.note).toBe('uploaded')
  })

  it.each([
    ['the first answers first', 0],
    ['the second answers first', 1],
  ])('keeps what was typed during the first of two reads back when %s', async (_name, first) => {
    const server = backend('draft')
    const form = await open()
    server.hold()
    const one = form.sync()
    await vi.waitFor(() => expect(server.asked).toHaveLength(1))
    form.setField('title', 'typed meanwhile')
    const two = form.sync()
    await vi.waitFor(() => expect(server.asked).toHaveLength(2))
    server.release(first)
    await (first === 0 ? one : two)
    server.pass()
    server.release(0)
    await Promise.all([one, two])

    expect(form.values.title).toBe('typed meanwhile')
  })

  it.each([
    ['the first answers first', 0],
    ['the second answers first', 1],
  ])('discards what was typed before a discard although an earlier read is open, when %s', async (_name, first) => {
    const server = backend('draft')
    const form = await open()
    server.hold()
    const one = form.sync()
    await vi.waitFor(() => expect(server.asked).toHaveLength(1))
    form.setField('title', 'discarded')
    const two = form.reload()
    await vi.waitFor(() => expect(server.asked).toHaveLength(2))
    server.release(first)
    await (first === 0 ? one : two)
    server.pass()
    server.release(0)
    await Promise.all([one, two])

    expect(form.values.title).toBe('Fair')
    expect(form.conflict.value).toBeNull()
  })

  it('still discards when a read that began later answers first', async () => {
    const server = backend('draft')
    const form = await open()
    form.setField('title', 'discarded')
    server.hold()
    const one = form.reload()
    await vi.waitFor(() => expect(server.asked).toHaveLength(1))
    const two = form.sync()
    await vi.waitFor(() => expect(server.asked).toHaveLength(2))
    server.release(1)
    await two
    server.pass()
    server.release(0)
    await one

    expect(form.values.title).toBe('Fair')
  })

  it('does not put an older answer over the one a later read brought', async () => {
    const server = backend('draft')
    const form = await open()
    server.hold()
    const one = form.sync()
    await vi.waitFor(() => expect(server.asked).toHaveLength(1))
    server.store({ note: 'newer' })
    const two = form.sync()
    await vi.waitFor(() => expect(server.asked).toHaveLength(2))
    server.release(1)
    await two
    server.pass()
    server.release(0)
    await one

    expect(form.values.note).toBe('newer')
  })

  it.each([...discarding, routes[0]!])(
    'does not show the text from before a save again when $name began before it and answers after it',
    async ({ read }) => {
      const server = backend('draft')
      const form = await open()
      server.hold()
      const done = read(form)
      await vi.waitFor(() => expect(server.asked).toHaveLength(1))
      server.pass()
      form.setField('title', 'saved since')
      expect((await form.submit()).ok).toBe(true)
      server.release(0)
      await done

      expect(form.values.title).toBe('saved since')
      expect(form.dirty.value).toBe(false)
    },
  )

  it('does not put an older answer over a newer version taken by a look for one', async () => {
    const server = backend('draft')
    const form = await open()
    server.hold()
    const done = form.sync()
    await vi.waitFor(() => expect(server.asked).toHaveLength(1))
    server.pass()
    server.store({ note: 'newer' })
    await form.checkFreshness()
    expect(form.values.note).toBe('newer')
    server.release(0)
    await done

    expect(form.values.note).toBe('newer')
  })

  it('still loads the stored version when two saves overtook the loading', async () => {
    const server = backend('draft')
    const form = await open()
    const saveWhileReading = async (title: string) => {
      server.pass()
      form.setField('title', title)
      expect((await form.submit()).ok).toBe(true)
    }
    server.hold()
    const done = form.reload()
    await vi.waitFor(() => expect(server.asked).toHaveLength(1))
    await saveWhileReading('first')
    server.hold()
    server.release(0)
    await vi.waitFor(() => expect(server.asked).toHaveLength(1))
    await saveWhileReading('second')
    server.store({ note: 'stored since' })
    server.release(0)
    await done

    expect(form.values).toMatchObject({ title: 'second', note: 'stored since' })
  })

  async function discardAcrossNewerVersion(colleague: string) {
    const server = backend('draft')
    const form = await open()
    server.hold()
    const done = form.reload()
    await vi.waitFor(() => expect(server.asked).toHaveLength(1))
    server.pass()
    server.store({ title: 'second' })
    await form.checkFreshness()
    expect(form.values.title).toBe('second')
    server.store({ title: colleague })
    server.release(0)
    await done
    return form
  }

  it.each(['third', 'Fair'])(
    'asks nothing when a discard is read again after a newer version was taken and the title is now %s',
    async (title) => {
      const form = await discardAcrossNewerVersion(title)

      expect(form.conflict.value).toBeNull()
      expect(form.values.title).toBe(title)
      expect(form.dirty.value).toBe(false)
    },
  )

  it('does not count an own save during a discard as typed input', async () => {
    const server = backend('draft')
    const form = await open()
    server.hold()
    const done = form.reload()
    await vi.waitFor(() => expect(server.asked).toHaveLength(1))
    server.pass()
    form.setField('title', 'saved')
    expect((await form.submit()).ok).toBe(true)
    server.store({ title: 'colleague' })
    server.release(0)
    await done

    expect(form.conflict.value).toBeNull()
    expect(form.values.title).toBe('colleague')
    expect(form.dirty.value).toBe(false)
  })

  it('does not count the row of a second discard as typed input of the first', async () => {
    const server = backend('draft')
    const form = await open()
    form.setField('title', 'mine')
    server.hold()
    const one = form.reload()
    await vi.waitFor(() => expect(server.asked).toHaveLength(1))
    server.store({ title: 'second' })
    const two = form.reload()
    await vi.waitFor(() => expect(server.asked).toHaveLength(2))
    server.release(1)
    await two
    server.store({ title: 'third' })
    server.pass()
    server.release(0)
    await one

    expect(form.conflict.value).toBeNull()
    expect(form.values.title).toBe('third')
    expect(form.dirty.value).toBe(false)
  })

  it('does not bring discarded input back when a read back after a step arrives during the discard', async () => {
    const server = backend('draft')
    const form = await open()
    form.setField('title', 'mine')
    server.hold()
    const done = form.reload()
    await vi.waitFor(() => expect(server.asked).toHaveLength(1))
    server.pass()
    server.store({ note: 'newer' })
    await form.sync()
    expect(form.values.title).toBe('mine')
    server.release(0)
    await done

    expect(form.values).toMatchObject({ title: 'Fair', note: 'newer' })
    expect(form.dirty.value).toBe(false)
  })
})
