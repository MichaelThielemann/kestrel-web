import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, nextTick, ref } from 'vue'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import type { LibraryItem } from '../utils/library'
import { boundaryCast } from '#kestrel/cast'
import type { ActionDeps } from '../actions/types'
import { useActionDeps } from './useActionDeps'
import { useMediaDetail } from './useMediaDetail'
import { useMediaOps } from './useMediaOps'
import { useMediaTextSave } from './useMediaTextSave'

const { schema } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
    collections: [],
    features: [],
    capabilities: {},
    mediaTextOrigin: true,
  }
  return { schema }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

function media(id: string, filename: string): MediaItem {
  return {
    id,
    filename,
    folder: '',
    contentType: 'image/jpeg',
    size: 2048,
    path: `/media/${id}/${filename}`,
    available: true,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'human' },
    textOrigin: { alt: null, description: null, title: null },
    width: 800,
    height: 600,
    alt: null,
    title: null,
    description: null,
    variants: [],
    variantCounts: { done: 0, pending: 0, error: 0, failed: 0 },
    focus: null,
    framing: { focus: null, crops: {}, width: 800, height: 600, ratios: [] },
  }
}

async function setup(initial: MediaItem[], api?: (route: unknown, options?: { body?: unknown }) => Promise<unknown>) {
  const files = ref(initial)
  const selected = ref<LibraryItem[]>([{ type: 'file', file: initial[0]! }])
  let detail!: ReturnType<typeof useMediaDetail>
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        const ops = useMediaOps()
        const base = useActionDeps()
        const deps =
          api === undefined
            ? base
            : boundaryCast<ActionDeps>(
                {
                  ...base,
                  api,
                  capabilities: { ...base.capabilities, route: () => ({ method: 'PATCH', path: '/media/a' }) },
                },
                'host',
              )
        const refresh = () => Promise.resolve()
        detail = useMediaDetail({
          enabled: true,
          selection: { selectedItems: computed(() => selected.value) },
          files,
          deps,
          ops: ops.port,
          refresh,
          texts: useMediaTextSave({ deps, ops: ops.port, refresh }),
          opError: ops.error,
          opErrorTone: ops.errorTone,
          saveFailed: () => 'failed',
        })
        return () => h('div')
      },
    }),
  )
  return { detail, files, selected, wrapper }
}

describe('the draft of the media detail', () => {
  it('stays on the file while the selection moves and is dropped by a discard', async () => {
    const { detail, selected } = await setup([media('a', 'a.jpg'), media('b', 'b.jpg')])
    expect(detail.file.value?.id).toBe('a')
    detail.draft.value = { filename: 'a.jpg', alt: 'Typed' }
    expect(detail.dirty.value).toBe(true)

    selected.value = [{ type: 'file', file: media('b', 'b.jpg') }]
    await nextTick()
    expect(detail.file.value?.id).toBe('a')
    expect(detail.diverged.value).toBe(true)
    expect(detail.draft.value.alt).toBe('Typed')

    detail.discard()
    expect(detail.file.value?.id).toBe('b')
    expect(detail.draft.value).toEqual({ filename: 'b.jpg', alt: '' })
  })

  it('is set aside when its file is moved to the trash and comes back with the file', async () => {
    const { detail, files, selected } = await setup([media('a', 'a.jpg'), media('b', 'b.jpg')])
    detail.draft.value = { filename: 'renamed.jpg', alt: 'Typed' }

    files.value = [media('b', 'b.jpg')]
    selected.value = []
    detail.forget(['a'])
    expect(detail.dirty.value).toBe(false)
    expect(detail.file.value).toBeNull()

    files.value = [media('a', 'a.jpg'), media('b', 'b.jpg')]
    detail.restored(['a'])
    expect(detail.file.value?.id).toBe('a')
    expect(detail.dirty.value).toBe(true)
    expect(detail.draft.value).toEqual({ filename: 'renamed.jpg', alt: 'Typed' })
  })

  it('does not bring a draft back for another file, nor after new input began', async () => {
    const { detail, files, selected } = await setup([media('a', 'a.jpg'), media('b', 'b.jpg')])
    detail.draft.value = { filename: 'a.jpg', alt: 'Typed' }
    selected.value = []
    detail.forget(['a'])

    detail.restored(['b'])
    expect(detail.dirty.value).toBe(false)

    selected.value = [{ type: 'file', file: media('b', 'b.jpg') }]
    files.value = [media('b', 'b.jpg')]
    await nextTick()
    detail.draft.value = { filename: 'b.jpg', alt: 'Other' }
    detail.restored(['a'])
    expect(detail.file.value?.id).toBe('b')
    expect(detail.draft.value.alt).toBe('Other')
  })

  it('saves an edited alt text in the primary content language and keeps a stored origin as mixed', async () => {
    const calls: Array<{ body?: unknown }> = []
    const stored = { kind: 'ai' as const, tool: 'Tool', model: 'm-1' }
    const { detail } = await setup(
      [{ ...media('a', 'a.jpg'), alt: 'Harbour', textOrigin: { alt: stored, title: null, description: null } }],
      (_route, options) => {
        calls.push({ body: options?.body })
        return Promise.resolve(media('a', 'a.jpg'))
      },
    )
    detail.draft.value = { filename: 'a.jpg', alt: 'Harbour at night' }
    await detail.save()
    expect(calls).toEqual([
      { body: { locale: 'de', alt: 'Harbour at night', textOrigin: { alt: { ...stored, kind: 'mixed' } } } },
    ])
  })

  it('sends no origin for an item without textOrigin and none when the server cannot take one', async () => {
    const calls: Array<{ body?: unknown }> = []
    const api = (_route: unknown, options?: { body?: unknown }) => {
      calls.push({ body: options?.body })
      return Promise.resolve(media('a', 'a.jpg'))
    }
    const old = media('a', 'a.jpg')
    Reflect.deleteProperty(old, 'textOrigin')
    const { detail } = await setup([{ ...old, alt: 'Harbour' }], api)
    detail.draft.value = { filename: 'a.jpg', alt: 'Harbour at night' }
    await detail.save()
    expect(calls).toEqual([{ body: { locale: 'de', alt: 'Harbour at night' } }])

    calls.length = 0
    schema.mediaTextOrigin = false
    const marked = await setup(
      [
        {
          ...media('a', 'a.jpg'),
          alt: 'Harbour',
          textOrigin: { alt: { kind: 'ai', tool: 'Tool', model: 'm-1' }, title: null, description: null },
        },
      ],
      api,
    )
    marked.detail.draft.value = { filename: 'a.jpg', alt: 'Harbour at night' }
    await marked.detail.save()
    schema.mediaTextOrigin = true
    expect(calls).toEqual([{ body: { locale: 'de', alt: 'Harbour at night' } }])
  })
})
