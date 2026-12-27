import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { useStrayNames } from './useStrayNames'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'

const PAGE = '11111111-1111-4111-8111-111111111111'
const NEWS = '22222222-2222-4222-8222-222222222222'
const FILE = '33333333-3333-4333-8333-333333333333'
const GONE = '44444444-4444-4444-8444-444444444444'

function collection(name: string, singular: string, readable = true) {
  return {
    name,
    mode: 'multi' as const,
    label: { singular, plural: `${singular}s` },
    fields: { title: { type: 'text' }, slug: { type: 'text' } },
    capabilities: readable ? { listAll: { method: 'GET' as const, path: `/admin/${name}`, maxLimit: 200 } } : {},
  }
}

let schema: AdminSchema
function setSchema(collections: ReturnType<typeof collection>[], media = true) {
  schema = boundaryCast<AdminSchema>(
    {
      locales: { all: ['en'], primary: 'en', prefixPrimary: false },
      collections,
      features: [],
      capabilities: media ? { listMedia: { method: 'GET', path: '/media' } } : {},
    },
    'host',
  )
}

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

type Rows = Record<string, unknown>[]

describe('the names of what stored values without a field refer to', () => {
  const unregister: (() => void)[] = []
  let calls: { name: string; query: Record<string, unknown> }[] = []

  beforeEach(async () => {
    calls = []
    setSchema([collection('pages', 'Page'), collection('news', 'News item')])
    await useSchema().load()
  })

  afterEach(() => {
    unregister.splice(0).forEach((fn) => fn())
  })

  function serveMedia(files: Record<string, string> = {}) {
    unregister.push(
      registerEndpoint('/api/media', {
        method: 'GET',
        handler: (event) => {
          const items = String(getQuery(event).ids)
            .split(',')
            .filter((id) => id in files)
            .map((id) => ({ id, filename: files[id] }))
          return { items, total: items.length }
        },
      }),
    )
  }

  function serve(name: string, answer: (asked: string[]) => Rows | Promise<Rows>) {
    unregister.push(
      registerEndpoint(`/api/admin/${name}`, {
        method: 'GET',
        handler: async (event) => {
          const query = getQuery(event)
          calls.push({ name, query })
          const items = await answer(String(query['id[in]']).split(','))
          return { items, total: items.length }
        },
      }),
    )
  }

  const holding = (rows: Rows) => (asked: string[]) => rows.filter((row) => asked.includes(String(row.id)))

  async function lookUp(ids: string[]) {
    let names!: ReturnType<typeof useStrayNames>
    let missing = ''
    await mountSuspended(
      defineComponent({
        setup() {
          const { t } = useT()
          missing = t('stray.referenceMissing')
          names = useStrayNames(() => ids)
          return () => h('div')
        },
      }),
    )
    return { names, missing }
  }

  const settled = () => new Promise((resolve) => setTimeout(resolve, 50))

  it('names an entry with its kind and copies its title, asking each collection once', async () => {
    serveMedia()
    serve('pages', holding([{ id: PAGE, title: 'Harbour' }]))
    serve('news', holding([{ id: NEWS, title: 'Opening' }]))
    const { names } = await lookUp([PAGE, NEWS])

    await vi.waitFor(() => expect(names.nameOf(PAGE)).toBe('Page: Harbour'))
    await vi.waitFor(() => expect(names.nameOf(NEWS)).toBe('News item: Opening'))
    expect(names.copyNameOf(PAGE)).toBe('Harbour')
    expect(calls.map(({ name }) => name).sort()).toEqual(['news', 'pages'])
    expect(String(calls[0]?.query['id[in]']).split(',').sort()).toEqual([PAGE, NEWS])
    expect(calls[0]?.query.limit).toBe('2')
  })

  it('asks no collection for a file, which is named as before', async () => {
    serveMedia({ [FILE]: 'plan.pdf' })
    serve('pages', () => [])
    serve('news', () => [])
    const { names } = await lookUp([FILE])

    await vi.waitFor(() => expect(names.nameOf(FILE)).toBe('plan.pdf'))
    expect(names.copyNameOf(FILE)).toBe('plan.pdf')
    await settled()
    expect(calls).toEqual([])
  })

  it('claims that nothing was found only once every collection has answered', async () => {
    let release: () => void = () => undefined
    const slow = new Promise<void>((resolve) => {
      release = resolve
    })
    serveMedia()
    serve('pages', () => [])
    serve('news', async () => {
      await slow
      return []
    })
    const { names, missing } = await lookUp([GONE])

    await vi.waitFor(() => expect(calls).toHaveLength(2))
    await settled()
    expect(names.nameOf(GONE)).toBeUndefined()
    release()
    await vi.waitFor(() => expect(names.nameOf(GONE)).toBe(missing))
    expect(names.copyNameOf(GONE)).toBeUndefined()
  })

  it('does not claim it where the role cannot read a collection', async () => {
    setSchema([collection('pages', 'Page'), collection('news', 'News item', false)])
    serveMedia()
    serve('pages', holding([{ id: PAGE, title: 'Harbour' }]))
    const { names } = await lookUp([PAGE, GONE])

    await vi.waitFor(() => expect(names.nameOf(PAGE)).toBe('Page: Harbour'))
    await settled()
    expect(names.nameOf(GONE)).toBeUndefined()
  })

  it('does not claim it where a collection fails to answer', async () => {
    serveMedia()
    serve('pages', () => [])
    unregister.push(
      registerEndpoint('/api/admin/news', {
        method: 'GET',
        handler: () => {
          throw createError({ statusCode: 500, statusMessage: 'down' })
        },
      }),
    )
    const { names } = await lookUp([GONE])

    await vi.waitFor(() => expect(calls).toHaveLength(1))
    await settled()
    expect(names.nameOf(GONE)).toBeUndefined()
  })

  it('does not claim it where a collection answers without filtering', async () => {
    serveMedia()
    serve('pages', () => [])
    serve('news', () => [{ id: NEWS, title: 'Opening' }])
    const { names } = await lookUp([GONE])

    await vi.waitFor(() => expect(calls).toHaveLength(2))
    await settled()
    expect(names.nameOf(GONE)).toBeUndefined()
  })

  it('does not claim it where the role cannot list files', async () => {
    setSchema([collection('pages', 'Page')], false)
    serve('pages', holding([{ id: PAGE, title: 'Harbour' }]))
    const { names } = await lookUp([PAGE, GONE])

    await vi.waitFor(() => expect(names.nameOf(PAGE)).toBe('Page: Harbour'))
    await settled()
    expect(names.nameOf(GONE)).toBeUndefined()
  })

  it('names an entry whose title the role does not see by its address', async () => {
    serveMedia()
    serve('pages', holding([{ id: PAGE, slug: 'harbour' }]))
    serve('news', () => [])
    setSchema([
      {
        ...collection('pages', 'Page'),
        fields: boundaryCast<ReturnType<typeof collection>['fields']>({ slug: { type: 'text' } }, 'host'),
      },
      collection('news', 'News item'),
    ])
    const { names } = await lookUp([PAGE])

    await vi.waitFor(() => expect(names.nameOf(PAGE)).toBe('Page: harbour'))
  })

  it('gives nothing to copy for an entry that has no title of its own', async () => {
    serveMedia()
    serve('pages', holding([{ id: PAGE, slug: 'harbour' }]))
    serve('news', holding([{ id: NEWS }]))
    const { names } = await lookUp([PAGE, NEWS])

    await vi.waitFor(() => expect(names.nameOf(PAGE)).toBe('Page: harbour'))
    await vi.waitFor(() => expect(names.nameOf(NEWS)).toContain('News item: '))
    expect(names.copyNameOf(PAGE)).toBeUndefined()
    expect(names.copyNameOf(NEWS)).toBeUndefined()
  })

  it('shortens a long title as it names it and copies it whole', async () => {
    const title = 'The long way round the harbour and back again before the evening'
    serveMedia()
    serve('pages', holding([{ id: PAGE, title }]))
    serve('news', () => [])
    const { names } = await lookUp([PAGE])

    await vi.waitFor(() => expect(names.nameOf(PAGE)).toBe('Page: The long way round the harbour and back…'))
    expect(names.copyNameOf(PAGE)).toBe(title)
  })

  it('asks in blocks that fit an address', async () => {
    const many = Array.from({ length: 150 }, (_, i) => `aaaaaaaa-0000-4000-8000-${String(i).padStart(12, '0')}`)
    setSchema([collection('pages', 'Page')])
    serveMedia()
    serve('pages', () => [])
    const { names, missing } = await lookUp(many)

    await vi.waitFor(() => expect(names.nameOf(many[149] ?? '')).toBe(missing))
    expect(calls.map(({ query }) => String(query['id[in]']).split(',').length)).toEqual([100, 50])
  })
})
